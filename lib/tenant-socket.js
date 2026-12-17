// lib/tenant-socket.js — テナント別 Socket.io（metaverse-simple コアプロトコル互換）

import { Server } from 'socket.io';

import { readTenantWorlds } from './tenant-api.js';
import {
    applyAdminTokenToSocket,
    cleanupTenantMediaOnDisconnect,
    ensureTenantMediasoupWorkers,
    handleTenantMediaRoomChange,
    registerTenantMenuSocketHandlers,
} from './tenant-socket-features.js';
import { cleanupTaikoMpOnDisconnect, registerTenantTaikoSocketHandlers } from './tenant-taiko-socket.js';
import {
    buildRoomPresenceSnapshotRows,
    collectPlayersToPrune,
    findDuplicateClientSessionSockets,
    findDuplicatePresenceSockets,
    findDuplicateUsernameSockets,
    normalizeClientSessionId,
    ROOM_PRESENCE_SNAPSHOT_INTERVAL_MS,
    serializePlayerMotionFields,
} from './tenant-player-presence.js';
import { resolvePresenceId } from './player-presence-id.js';
import {
    applyAdminKickToSocket,
    replyAdminKickPlayer,
    resolveAdminKickPlayerRequest,
    buildAdminKickRejectionPayload,
} from './tenant-admin-kick.js';
import {
    registerLobbyPresence,
    setLobbyKickDispatcher,
    unregisterLobbyPresence,
} from './platform-lobby-presence-registry.js';
import { getHookRegistry, HOOKS } from './hook-registry.js';
import { moderateDisplayNameForJoin } from './display-name-moderation-policy.js';
import { notifyDiscordActivity } from './discord-activity-webhook.js';
import { normalizePlayerAnimState } from './player-anim-state.js';
import { isLobbyUserRefBanned } from './lobby-user-ban.js';
import {
    assertTenantSocketJoinAuthorized,
    warnTenantSocketJoinAuthIfNeeded,
} from './tenant-socket-auth.js';
import { buildSocketIoCorsOptions } from './socket-cors.js';
import {
    applyAircraftPoseFromPlayerUpdate,
    buildAircraftSnapshotList,
    releaseAllAircraftForPlayerInRoom,
} from './aircraft-server/room-aircraft.js';
import { isTenantPluginEnabled } from '../db/tenant-plugins-registry.js';

export { normalizePlayerAnimState } from './player-anim-state.js';



const DEFAULT_ROOM = 'lobby';

const PLAYERS_UPDATE_INTERVAL_MS = 33;
const PING_STALE_MS = 15000;



/** @type {Map<string, Map<string, { players: Map<string, object> }>>} */

const tenantRoomStates = new Map();



/** @type {Map<string, import('socket.io').Server>} */

const tenantIoServers = new Map();



/** @type {Map<string, ReturnType<typeof setInterval>>} */

const tenantTickTimers = new Map();

/** @type {Map<string, Map<string, number>>} tenantId -> roomId -> last snapshot ms */
const tenantRoomPresenceSnapshotAt = new Map();

/**
 * tenant 用 Socket.io を解放する（共有 http.Server は閉じない）
 * @param {import('socket.io').Server | undefined} io
 */
function disposeTenantSocketServer(io) {
    if (!io) return;
    try {
        io.disconnectSockets(true);
        io.removeAllListeners();
        // io.close() は共有 httpServer まで閉じるため使用しない
    } catch {
        /* ignore */
    }
}


/**

 * tenant の room state を取得または作成

 * @param {string} tenantId

 * @param {string} roomId

 */

export function getTenantRoomState(tenantId, roomId) {

    if (!tenantRoomStates.has(tenantId)) {

        tenantRoomStates.set(tenantId, new Map());

    }

    const byTenant = tenantRoomStates.get(tenantId);

    if (!byTenant.has(roomId)) {

        byTenant.set(roomId, {
            players: new Map(),
            aircraft: { pilots: new Map(), poses: new Map() },
        });

    }

    return byTenant.get(roomId);

}



/**

 * worlds.json に存在する room ID か

 * @param {import('./tenant-registry.js').TenantRecord} tenant

 * @param {string} roomId

 */

function isValidRoomForTenant(tenant, roomId) {

    const worlds = readTenantWorlds(tenant);

    if (!worlds) return roomId === DEFAULT_ROOM;

    return Object.prototype.hasOwnProperty.call(worlds, roomId);

}



/**

 * @param {object} player

 * @returns {string}

 */

function getPlayerDisplayName(player) {

    return String(player.username || 'Guest').trim() || 'Guest';

}



/**

 * @param {object} player

 * @returns {object}

 */

function serializePlayerForSnapshot(player) {
    const now = Date.now();
    const pingFresh =
        player.pingReportedAt != null &&
        typeof player.pingReportedAt === 'number' &&
        (now - player.pingReportedAt) < PING_STALE_MS;
    const pingMs = pingFresh && player.pingMs != null ? player.pingMs : null;
    const fpsSample = pingFresh && player.fpsSample != null ? player.fpsSample : null;
    const perfTier = pingFresh && player.perfTier ? player.perfTier : null;

    const motion = serializePlayerMotionFields(player, { omitHighFrequency: false });

    return {
        id: player.id,
        presenceId: player.presenceId || player.id,
        username: player.username,
        displayName: getPlayerDisplayName(player),
        position: motion.position,
        rotation: motion.rotation,
        quaternion: motion.quaternion,
        world: player.world,
        adminInvisible: !!player.adminInvisible,
        adminCameraMode: false,
        pilotingAircraftId: player.pilotingAircraftId || null,
        passengeringAircraftId: null,
        animState: normalizePlayerAnimState(motion.animState ?? player.animState),
        avatarId: player.avatarId || null,
        vcMicOn: false,
        vcSpeakerOn: false,
        vcVideoOn: false,
        pingMs,
        fpsSample,
        perfTier,
        role: undefined,
    };
}



/**

 * ルーム内プレイヤーを players-update で配信

 * @param {import('socket.io').Server} io

 * @param {string} roomId

 * @param {ReturnType<typeof getTenantRoomState>} roomState

 */

/**
 * ルームからプレイヤーを除去し player-left を配信する
 * @param {import('socket.io').Server} io
 * @param {string} roomId
 * @param {ReturnType<typeof getTenantRoomState>} roomState
 * @param {string} socketId
 * @param {{ disconnectSocket?: boolean }} [options]
 * @returns {boolean}
 */
function removePlayerFromRoom(io, roomId, roomState, socketId, options = {}) {
    if (!roomState.players.has(socketId)) return false;

    if (options.disconnectSocket) {
        const sock = io.sockets.sockets.get(socketId);
        if (sock) {
            try {
                sock.disconnect(true);
            } catch {
                /* ignore */
            }
        }
    }

    roomState.players.delete(socketId);
    io.to(roomId).emit('player-left', socketId);
    return true;
}

/**
 * 切断済み・ping 途切れのプレイヤーをルーム状態から掃除する
 * @param {import('socket.io').Server} io
 * @param {string} tenantId
 * @param {string} roomId
 * @param {ReturnType<typeof getTenantRoomState>} roomState
 */
function reconcileRoomPlayers(io, tenantId, roomId, roomState) {
    const now = Date.now();
    const toRemove = collectPlayersToPrune(roomState, {
        now,
        isSocketConnected: (socketId) => {
            const sock = io.sockets.sockets.get(socketId);
            return !!(sock && sock.connected);
        },
    });

    if (toRemove.length === 0) return;

    for (const { socketId, reason } of toRemove) {
        removePlayerFromRoom(io, roomId, roomState, socketId, {
            disconnectSocket: reason === 'stale_ping' || reason === 'stale_motion',
        });
    }
}

/**
 * 同一ブラウザセッション・同一ユーザー名の古い接続を切断する
 * @param {import('socket.io').Server} io
 * @param {string} tenantId
 * @param {import('socket.io').Socket} keepSocket
 * @param {{ clientSessionId?: string | null, username?: string, presenceId?: string }} identity
 */
function evictSupersededPlayerSessions(io, tenantId, keepSocket, identity = {}) {
    const affectedRooms = new Set();

    const clientSessionId = identity.clientSessionId
        ? normalizeClientSessionId(identity.clientSessionId)
        : null;
    const presenceId = identity.presenceId;
    if (presenceId) {
        for (const { roomId, socketId } of findDuplicatePresenceSockets(
            tenantRoomStates,
            tenantId,
            keepSocket.id,
            presenceId,
        )) {
            const roomState = getTenantRoomState(tenantId, roomId);
            if (removePlayerFromRoom(io, roomId, roomState, socketId, { disconnectSocket: true })) {
                affectedRooms.add(roomId);
            }
        }
    }

    if (clientSessionId) {
        for (const { roomId, socketId } of findDuplicateClientSessionSockets(
            tenantRoomStates,
            tenantId,
            keepSocket.id,
            clientSessionId,
        )) {
            const roomState = getTenantRoomState(tenantId, roomId);
            if (removePlayerFromRoom(io, roomId, roomState, socketId, { disconnectSocket: true })) {
                affectedRooms.add(roomId);
            }
        }
    }

    const username = identity.username;
    if (username) {
        for (const { roomId, socketId } of findDuplicateUsernameSockets(
            tenantRoomStates,
            tenantId,
            keepSocket.id,
            username,
        )) {
            const roomState = getTenantRoomState(tenantId, roomId);
            if (removePlayerFromRoom(io, roomId, roomState, socketId, { disconnectSocket: true })) {
                affectedRooms.add(roomId);
            }
        }
    }

    for (const roomId of affectedRooms) {
        emitPlayersUpdate(io, tenantId, roomId, getTenantRoomState(tenantId, roomId));
    }
}

/**
 * @param {object} player
 * @param {boolean} omitHighFrequency
 */
function serializePlayerForClientSnapshot(player, omitHighFrequency) {
    const base = serializePlayerForSnapshot(player);
    if (!omitHighFrequency) return base;
    const motion = serializePlayerMotionFields(player, { omitHighFrequency: true });
    return {
        ...base,
        position: motion.position,
        rotation: motion.rotation,
        quaternion: motion.quaternion,
        animState: motion.animState,
    };
}

function emitRoomPresenceSnapshot(io, tenantId, roomId, roomState) {
    io.to(roomId).emit('room-presence-snapshot', {
        timestamp: Date.now(),
        players: buildRoomPresenceSnapshotRows(roomState),
    });
    if (!tenantRoomPresenceSnapshotAt.has(tenantId)) {
        tenantRoomPresenceSnapshotAt.set(tenantId, new Map());
    }
    tenantRoomPresenceSnapshotAt.get(tenantId).set(roomId, Date.now());
}

function emitPlayersUpdate(io, tenantId, roomId, roomState) {
    const tickTimestamp = Date.now();
    const visiblePlayers = [...roomState.players.values()].filter(
        (p) => !p.adminInvisible && !p.adminCameraMode,
    );
    const aircraft =
        isTenantPluginEnabled(tenantId, 'aircraft') && buildAircraftSnapshotList(roomState);

    const room = io.sockets.adapter.rooms.get(roomId);
    if (!room || room.size === 0) {
        return;
    }

    for (const socketId of room) {
        const sock = io.sockets.sockets.get(socketId);
        if (!sock) continue;
        const omitHighFrequency = sock.data?.positionDcActive === true;
        const playersArray = visiblePlayers.map((p) =>
            serializePlayerForClientSnapshot(p, omitHighFrequency),
        );
        sock.emit('players-update', {
            timestamp: tickTimestamp,
            players: playersArray,
            aircraft,
            positionTransport: omitHighFrequency ? 'datachannel' : 'socket',
        });
    }
}



/**

 * プレイヤーを別ルームへ移動

 * @param {import('socket.io').Server} io

 * @param {import('./tenant-registry.js').TenantRecord} tenant

 * @param {import('socket.io').Socket} socket

 * @param {object} playerState

 * @param {string} oldRoom

 * @param {string} newRoom

 */

function movePlayerToRoom(io, tenant, socket, playerState, oldRoom, newRoom) {

    const oldState = getTenantRoomState(tenant.id, oldRoom);

    oldState.players.delete(socket.id);

    socket.leave(oldRoom);



    socket.join(newRoom);

    socket.data.currentRoom = newRoom;

    playerState.world = newRoom;



    const newState = getTenantRoomState(tenant.id, newRoom);

    newState.players.set(socket.id, playerState);



    socket.to(oldRoom).emit('player-left', socket.id);

    socket.to(newRoom).emit('player-joined', playerState);

    emitPlayersUpdate(io, tenant.id, oldRoom, oldState);

    emitPlayersUpdate(io, tenant.id, newRoom, newState);

}



/**

 * tenant 用 Socket.io ハンドラを登録

 * @param {import('socket.io').Server} io

 * @param {import('./tenant-registry.js').TenantRecord} tenant

 */

function attachTenantSocketHandlers(io, tenant) {

    void ensureTenantMediasoupWorkers().catch((err) => {
        console.error(`[tenant:${tenant.id}] mediasoup init failed:`, err);
    });

    io.on('connection', (socket) => {

        try {

            applyAdminTokenToSocket(socket);

            const roomId = DEFAULT_ROOM;

            if (!isValidRoomForTenant(tenant, roomId)) {

                socket.emit('error', { message: 'invalid_room' });

                socket.disconnect(true);

                return;

            }



            socket.join(roomId);

            socket.data.tenantId = tenant.id;

            socket.data.currentRoom = roomId;



            const roomState = getTenantRoomState(tenant.id, roomId);

            reconcileRoomPlayers(io, tenant.id, roomId, roomState);

            const clientSessionId = normalizeClientSessionId(socket.handshake.auth?.clientSessionId);
            socket.data.clientSessionId = clientSessionId;
            const presenceId = resolvePresenceId(clientSessionId, socket.id);

            const authAvatarId =
                typeof socket.handshake.auth?.avatarId === 'string'
                    ? socket.handshake.auth.avatarId.trim()
                    : '';

            const playerState = {

                id: socket.id,

                username: socket.data.isAdmin ? 'admin' : 'Guest',

                position: { x: 0, y: 10, z: 0 },

                rotation: { x: 0, y: 0, z: 0 },

                quaternion: { x: 0, y: 0, z: 0, w: 1 },

                world: roomId,

                timestamp: Date.now(),

                animState: 'idle',

                adminInvisible: false,

                isAdmin: !!socket.data.isAdmin,

                pingMs: null,

                pingReportedAt: null,

                fpsSample: null,

                perfTier: null,

                avatarId: authAvatarId || null,

                uiLocale: 'ja',

                clientSessionId: clientSessionId ?? null,

                presenceId,

                lastMotionAt: Date.now(),

            };

            evictSupersededPlayerSessions(io, tenant.id, socket, {
                clientSessionId,
                username: playerState.username,
                presenceId,
            });

            roomState.players.set(socket.id, playerState);

            socket.emit('sim:hello', {

                service: 'metaverse-simulation-tenant',

                tenantId: tenant.id,

                id: socket.id,

                presenceId,

            });

            notifyDiscordActivity('player_join', {
                userName: playerState.username,
                room: `${tenant.id}/${roomId}`,
            });



            const currentPlayers = [...roomState.players.values()];

            socket.emit('current-players', currentPlayers);

            socket.to(roomId).emit('player-joined', playerState);

            emitPlayersUpdate(io, tenant.id, roomId, roomState);

            void getHookRegistry().emitAsync(HOOKS.SOCKET_TENANT_CONNECT, {
                tenantId: tenant.id,
                tenant,
                io,
                socket,
            });

            registerTenantMenuSocketHandlers(socket, io, tenant, {
                getRoomState: getTenantRoomState,
                isValidWorld: (worldId) => isValidRoomForTenant(tenant, worldId),
            });
            registerTenantTaikoSocketHandlers(socket, io, tenant);



            socket.on('ping', (data, callback) => {

                if (typeof callback === 'function') {

                    callback({ ts: data?.ts ?? Date.now() });

                }

            });



            socket.on('report-ping', (payload) => {

                try {

                    const pingMs = payload && typeof payload.pingMs === 'number' ? payload.pingMs : NaN;

                    if (!(pingMs >= 0 && pingMs < 10000)) return;

                    const fpsSample =
                        payload.fpsSample != null &&
                        typeof payload.fpsSample === 'number' &&
                        Number.isFinite(payload.fpsSample)
                            ? Math.max(0, Math.min(1000, Math.floor(payload.fpsSample)))
                            : null;

                    let perfTier = payload.perfTier;

                    if (perfTier !== 'low' && perfTier !== 'medium' && perfTier !== 'high') {

                        perfTier =
                            fpsSample != null
                                ? fpsSample <= 25
                                  ? 'low'
                                  : fpsSample <= 45
                                    ? 'medium'
                                    : 'high'
                                : null;

                    }

                    playerState.pingMs = Math.round(pingMs);

                    playerState.pingReportedAt = Date.now();
                    // ワールド読み込み中など player-update / DC 未開始でも生存扱いにする
                    playerState.lastMotionAt = Date.now();

                    playerState.fpsSample = fpsSample;

                    playerState.perfTier = perfTier;

                    roomState.players.set(socket.id, playerState);

                } catch (e) {

                    console.error(`[tenant:${tenant.id}] report-ping:`, e);

                }

            });



            socket.on('set-username', async (data) => {

                try {

                    const name = String(data?.username ?? data ?? '').trim();

                    if (name.length < 1 || name.length > 32) return;

                    const moderation = await moderateDisplayNameForJoin({ displayName: name });
                    if (!moderation.allowed) {
                        socket.emit('error', {
                            message: 'display_name_rejected',
                            code: 'display_name_rejected',
                        });
                        return;
                    }

                    playerState.username = name;
                    if (socket.data.clientSessionId) {
                        playerState.clientSessionId = socket.data.clientSessionId;
                    }

                    roomState.players.set(socket.id, playerState);

                    evictSupersededPlayerSessions(io, tenant.id, socket, {
                        clientSessionId: socket.data.clientSessionId,
                        username: name,
                        presenceId: playerState.presenceId,
                    });

                    io.to(roomId).emit('player-username-updated', {

                        id: socket.id,

                        username: name,

                        displayName: name,

                    });

                    emitPlayersUpdate(io, tenant.id, socket.data.currentRoom || roomId, roomState);

                    notifyDiscordActivity('login', {
                        userId: socket.id,
                        userName: name,
                        room: `${tenant.id}/${roomId}`,
                    });

                    const userRef = socket.handshake.auth?.lobbyUserRef
                        ? String(socket.handshake.auth.lobbyUserRef)
                        : '';
                    registerLobbyPresence({
                        userRef,
                        displayName: name,
                        tenantId: tenant.id,
                        socketId: socket.id,
                    });

                } catch (e) {

                    console.error(`[tenant:${tenant.id}] set-username:`, e);

                    socket.emit('error', { message: 'set_username_failed' });

                }

            });



            socket.on('player-update', (data) => {

                try {

                    const currentRoom = socket.data.currentRoom || roomId;

                    const state = getTenantRoomState(tenant.id, currentRoom);

                    const player = state.players.get(socket.id);

                    if (!player) return;

                    if (data?.adminInvisible !== undefined && socket.data.isAdmin) {
                        const nextInvisible = !!data.adminInvisible;
                        if (player.adminInvisible !== nextInvisible) {
                            player.adminInvisible = nextInvisible;
                            state.players.set(socket.id, player);
                            emitPlayersUpdate(io, tenant.id, currentRoom, state);
                        }
                    }

                    const incomingTimestamp = data?.timestamp || Date.now();

                    if (incomingTimestamp <= (player.timestamp || 0)) return;



                    if (data?.position) {

                        const pos = data.position;

                        if ([pos.x, pos.y, pos.z].every((n) => typeof n === 'number' && Number.isFinite(n))) {

                            player.position = { x: pos.x, y: pos.y, z: pos.z };

                        }

                    }

                    if (data?.rotation) player.rotation = data.rotation;

                    if (data?.quaternion) player.quaternion = data.quaternion;

                    if (data?.animState !== undefined) {

                        player.animState = normalizePlayerAnimState(data.animState);

                    }

                    if (isTenantPluginEnabled(tenant.id, 'aircraft')) {
                        applyAircraftPoseFromPlayerUpdate(state, player, data, incomingTimestamp);
                    }

                    const targetWorld = data?.world;

                    if (targetWorld && targetWorld !== currentRoom && isValidRoomForTenant(tenant, targetWorld)) {

                        movePlayerToRoom(io, tenant, socket, player, currentRoom, targetWorld);

                        return;

                    }



                    player.timestamp = incomingTimestamp;

                    player.world = currentRoom;

                    player.lastMotionAt = Date.now();

                    state.players.set(socket.id, player);

                } catch (e) {

                    console.error(`[tenant:${tenant.id}] player-update:`, e);

                    socket.emit('error', { message: 'player_update_failed' });

                }

            });



            socket.on('change-world', (data, callback) => {

                try {

                    const oldRoom = socket.data.currentRoom || roomId;

                    const newRoom = String(data?.world || DEFAULT_ROOM).trim() || DEFAULT_ROOM;



                    if (oldRoom === newRoom) {

                        if (typeof callback === 'function') callback({ ok: true });

                        return;

                    }



                    if (!isValidRoomForTenant(tenant, newRoom)) {

                        const err = { error: 'invalid_world', message: '存在しないワールドです。' };

                        if (typeof callback === 'function') callback(err);

                        else socket.emit('change-world-rejected', err);

                        return;

                    }



                    const state = getTenantRoomState(tenant.id, oldRoom);

                    const player = state.players.get(socket.id);

                    if (!player) return;



                    movePlayerToRoom(io, tenant, socket, player, oldRoom, newRoom);

                    void handleTenantMediaRoomChange(socket, io, tenant.id, newRoom);

                    if (typeof callback === 'function') callback({ ok: true, world: newRoom });

                } catch (e) {

                    console.error(`[tenant:${tenant.id}] change-world:`, e);

                    if (typeof callback === 'function') {

                        callback({ error: 'change_world_failed', message: 'ワールド切替に失敗しました。' });

                    }

                }

            });



            socket.on('admin-kick-player', (data, callback) => {
                if (!socket.data.isAdmin) return;
                const targetSocketId = data?.targetSocketId;
                const targetSocket = typeof targetSocketId === 'string'
                    ? io.sockets.sockets.get(targetSocketId)
                    : undefined;
                const error = resolveAdminKickPlayerRequest(
                    socket,
                    targetSocketId,
                    targetSocket,
                    tenant.id,
                );
                if (error) {
                    console.warn(`[tenant:${tenant.id}] admin-kick rejected: ${error}`);
                    replyAdminKickPlayer(socket, buildAdminKickRejectionPayload(error), callback);
                    return;
                }
                applyAdminKickToSocket(targetSocket);
                replyAdminKickPlayer(socket, { ok: true }, callback);
                console.log(`[tenant:${tenant.id}] admin kicked player ${targetSocketId}`);
            });



            socket.on('disconnect', () => {

                try {

                    void cleanupTenantMediaOnDisconnect(socket, io, tenant.id);
                    cleanupTaikoMpOnDisconnect(io, tenant.id, socket.id);

                    const rid = socket.data.currentRoom || roomId;

                    const state = getTenantRoomState(tenant.id, rid);

                    const leaving = state.players.get(socket.id);
                    const leaveName = leaving ? getPlayerDisplayName(leaving) : 'Guest';

                    if (isTenantPluginEnabled(tenant.id, 'aircraft')) {
                        releaseAllAircraftForPlayerInRoom(io, rid, socket.id, tenant.id);
                    }

                    state.players.delete(socket.id);

                    socket.to(rid).emit('player-left', socket.id);

                    emitPlayersUpdate(io, tenant.id, rid, state);

                    notifyDiscordActivity('logout', { userName: leaveName });
                    unregisterLobbyPresence(socket.id);

                    void getHookRegistry().emitAsync(HOOKS.SOCKET_TENANT_DISCONNECT, {
                        tenantId: tenant.id,
                        tenant,
                        io,
                        socket,
                    });
                } catch (e) {

                    console.error(`[tenant:${tenant.id}] disconnect:`, e);

                }

            });

        } catch (e) {

            console.error(`[tenant:${tenant.id}] connection error:`, e);

            try {

                socket.emit('error', { message: 'connection_failed' });

                socket.disconnect(true);

            } catch {

                /* ignore */

            }

        }

    });

}



/**

 * tenant ごとの players-update ティック

 * @param {import('socket.io').Server} io

 * @param {string} tenantId

 */

function startTenantPlayersUpdateTick(io, tenantId) {

    if (tenantTickTimers.has(tenantId)) {

        clearInterval(tenantTickTimers.get(tenantId));

    }

    const timer = setInterval(() => {

        const byTenant = tenantRoomStates.get(tenantId);

        if (!byTenant) return;

        for (const [roomId, roomState] of byTenant.entries()) {

            reconcileRoomPlayers(io, tenantId, roomId, roomState);

            if (roomState.players.size === 0) continue;

            emitPlayersUpdate(io, tenantId, roomId, roomState);

            const snapshotMap = tenantRoomPresenceSnapshotAt.get(tenantId) || new Map();
            const lastSnap = snapshotMap.get(roomId) || 0;
            if (Date.now() - lastSnap >= ROOM_PRESENCE_SNAPSHOT_INTERVAL_MS) {
                emitRoomPresenceSnapshot(io, tenantId, roomId, roomState);
            }

        }

    }, PLAYERS_UPDATE_INTERVAL_MS);

    tenantTickTimers.set(tenantId, timer);

}



/**
 * 単一 tenant 用 Socket.io Server を httpServer に attach する
 * @param {import('http').Server} httpServer
 * @param {import('./tenant-registry.js').TenantRecord} tenant
 * @param {{ corsOrigins?: string[] }} options
 */
export function registerTenantSocketServer(httpServer, tenant, options = {}) {
    if (tenantIoServers.has(tenant.id)) {
        unregisterTenantSocketServer(tenant.id);
    }

    const cors = buildSocketIoCorsOptions(options);
    const socketPath = `/${tenant.id}/socket.io`;
    const io = new Server(httpServer, {
        path: socketPath,
        cors,
    });

    io.use((socket, next) => {
        const userRef = socket.handshake.auth?.lobbyUserRef;
        if (!userRef) {
            next();
            return;
        }
        isLobbyUserRefBanned(String(userRef))
            .then((banned) => (banned ? next(new Error('banned')) : next()))
            .catch(next);
    });

    io.use((socket, next) => {
        assertTenantSocketJoinAuthorized(tenant, socket, next);
    });

    warnTenantSocketJoinAuthIfNeeded(tenant);

    attachTenantSocketHandlers(io, tenant);
    startTenantPlayersUpdateTick(io, tenant.id);
    tenantIoServers.set(tenant.id, io);

    setLobbyKickDispatcher(({ tenantId, socketIds }) => {
        const targetIo = tenantIoServers.get(String(tenantId || '').trim());
        if (!targetIo) return;
        for (const socketId of socketIds) {
            const targetSocket = targetIo.sockets.sockets.get(socketId);
            if (targetSocket) applyAdminKickToSocket(targetSocket);
        }
    });
    console.log(`[tenant-socket] registered path ${socketPath}`);
}



/**
 * @param {string} tenantId
 * @returns {import('socket.io').Server | undefined}
 */
export function getTenantIoServer(tenantId) {
    return tenantIoServers.get(String(tenantId || '').trim());
}



/**
 * tenant の Socket.io を解除し接続・状態をクリアする
 * @param {string} tenantId
 */
export function unregisterTenantSocketServer(tenantId) {
    const id = String(tenantId || '').trim();
    const io = tenantIoServers.get(id);
    if (io) {
        disposeTenantSocketServer(io);
        tenantIoServers.delete(id);
    }

    const timer = tenantTickTimers.get(id);
    if (timer) {
        clearInterval(timer);
        tenantTickTimers.delete(id);
    }

    tenantRoomStates.delete(id);
    tenantRoomPresenceSnapshotAt.delete(id);
    console.log(`[tenant-socket] unregistered tenant: ${id}`);
}



/**
 * 登録 tenant ごとに Socket.io Server を httpServer に attach

 * @param {import('http').Server} httpServer

 * @param {import('./tenant-registry.js').TenantRecord[]} tenants

 * @param {{ corsOrigins?: string[] }} options

 */

export function registerTenantSocketServers(httpServer, tenants, options = {}) {

    for (const [tenantId, io] of tenantIoServers) {

        disposeTenantSocketServer(io);

        tenantIoServers.delete(tenantId);

    }

    for (const timer of tenantTickTimers.values()) {

        clearInterval(timer);

    }

    tenantTickTimers.clear();

    tenantRoomStates.clear();



    for (const tenant of tenants) {

        registerTenantSocketServer(httpServer, tenant, options);

    }

}



/**

 * tenant の接続プレイヤー数（検証用）

 * @param {string} tenantId

 * @returns {number}

 */

export function getTenantPlayerCount(tenantId) {

    const byTenant = tenantRoomStates.get(tenantId);

    if (!byTenant) return 0;

    let total = 0;

    for (const room of byTenant.values()) {

        total += room.players.size;

    }

    return total;

}



/**

 * 全 tenant の Socket 統計

 * @returns {Array<{ tenantId: string, players: number, rooms: number }>}

 */

export function getTenantSocketStatsList() {

    const rows = [];

    for (const tenantId of tenantIoServers.keys()) {

        const byTenant = tenantRoomStates.get(tenantId);

        let players = 0;

        let rooms = 0;

        if (byTenant) {

            for (const room of byTenant.values()) {

                rooms += 1;

                players += room.players.size;

            }

        }

        rows.push({ tenantId, players, rooms });

    }

    return rows;

}



/**

 * 登録済み Socket.io tenant ID 一覧

 * @returns {string[]}

 */

export function listRegisteredTenantSocketIds() {

    return [...tenantIoServers.keys()];

}



/**

 * プラットフォーム全体の Socket 集計

 * @returns {{ totalPlayers: number, totalRooms: number, tenantCount: number }}

 */

export function getPlatformSocketTotals() {

    let totalPlayers = 0;

    let totalRooms = 0;

    for (const byTenant of tenantRoomStates.values()) {

        for (const room of byTenant.values()) {

            totalRooms += 1;

            totalPlayers += room.players.size;

        }

    }

    return {

        totalPlayers,

        totalRooms,

        tenantCount: tenantIoServers.size,

    };

}

