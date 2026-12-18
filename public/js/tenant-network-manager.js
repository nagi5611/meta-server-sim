// public/js/tenant-network-manager.js — 安定 presenceId・位置 DataChannel・在室スナップショット

import NetworkManager from '../../../metaverse-simple/public/js/network-manager.js';
import { listPresenceIdsToPrune } from '../../lib/player-presence-id.js';
import { decodePositionMotion } from '../../lib/tenant-position-motion.js';
import { TenantPositionDataChannel } from './tenant-position-datachannel.js';

/** Playwright E2E: ping 猶予を connect イベントより前に適用する */
function isTenantE2EHarnessEnabled() {
    return (
        document.documentElement?.dataset?.e2eHarness === '1' ||
        window.__TENANT_E2E_HARNESS__ === '1'
    );
}

/**
 * metaverse-simple の NetworkManager を拡張する。
 * ワールド読込の onLoadStart で setWorldViewDisplayReady(false) が呼ばれると
 * 親実装が _pendingRemotePlayerCreates を空にしてしまうのを防ぐ setWorldViewDisplayReady を提供。
 */
export default class TenantNetworkManager extends NetworkManager {
    constructor(playerManager) {
        super(playerManager);
        /** @type {string | null} */
        this.myPresenceId = null;
        /** @type {Map<string, string>} socketId -> presenceId */
        this.socketIdToPresenceId = new Map();
        /** @type {Map<string, string>} presenceId -> avatar key in PlayerManager */
        this.presenceToAvatarKey = new Map();
        /** @type {Set<string>} */
        this.knownRemotePresenceIds = new Set();
        /** @type {TenantPositionDataChannel | null} */
        this.positionDataChannel = null;
        /** @type {'socket' | 'datachannel' | null} */
        this.positionTransportMode = null;
        this._characterControllerForUpdates = null;
        this._presenceHandlersBound = false;
    }

    /**
     * @param {object} player
     * @returns {string}
     */
    _avatarKeyForPlayer(player) {
        return String(player?.presenceId || player?.id || '');
    }

    /**
     * @param {string} socketId
     * @param {string} presenceId
     */
    _mapSocketPresence(socketId, presenceId) {
        if (!socketId || !presenceId) return;
        const prevPresence = this.socketIdToPresenceId.get(socketId);
        if (prevPresence && prevPresence !== presenceId) {
            this._removeAvatarByPresenceId(prevPresence);
        }
        this.socketIdToPresenceId.set(socketId, presenceId);
        this.presenceToAvatarKey.set(presenceId, presenceId);
        if (socketId !== this.myPlayerId) {
            this.knownRemotePresenceIds.add(presenceId);
        }
    }

    /**
     * @param {string} presenceId
     */
    _removeAvatarByPresenceId(presenceId) {
        if (!presenceId) return;
        const avatarKey = this.presenceToAvatarKey.get(presenceId) || presenceId;
        this.knownRemotePresenceIds.delete(presenceId);
        this.presenceToAvatarKey.delete(presenceId);
        for (const [sid, pid] of this.socketIdToPresenceId) {
            if (pid === presenceId) {
                this.socketIdToPresenceId.delete(sid);
            }
        }
        this._remoteAircraftOccupied.delete(avatarKey);
        this.playerManager.removeRemotePlayer(avatarKey);
    }

    /**
     * @param {string} socketId
     */
    _removeBySocketId(socketId) {
        const presenceId = this.socketIdToPresenceId.get(socketId);
        if (presenceId) {
            this._removeAvatarByPresenceId(presenceId);
            return;
        }
        this._remoteAircraftOccupied.delete(socketId);
        this.playerManager.removeRemotePlayer(socketId);
    }

    _bindTenantPresenceHandlers() {
        if (!this.socket || this._presenceHandlersBound) return;
        this._presenceHandlersBound = true;

        this.socket.on('sim:hello', (msg) => {
            this.myPresenceId = msg?.presenceId || this.myPlayerId;
            if (this.myPlayerId) {
                this._mapSocketPresence(this.myPlayerId, this.myPresenceId);
            }
        });

        this.socket.on('disconnect', () => {
            this.positionDataChannel?.teardown();
            this.positionTransportMode = null;
        });

        this.socket.on('connect', () => {
            void this._ensurePositionDataChannel();
        });

        this.socket.on('room-presence-snapshot', (snap) => {
            const rows = Array.isArray(snap?.players) ? snap.players : [];
            const ids = new Set(rows.map((r) => r.presenceId).filter(Boolean));
            if (this.myPresenceId) ids.add(this.myPresenceId);
            const prune = listPresenceIdsToPrune(this.knownRemotePresenceIds, ids);
            for (const pid of prune) {
                this._removeAvatarByPresenceId(pid);
            }
            for (const row of rows) {
                if (row.socketId && row.presenceId) {
                    this._mapSocketPresence(row.socketId, row.presenceId);
                }
            }
            this.updatePlayerCount();
        });
    }

    async _ensurePositionDataChannel() {
        if (!this.socket) return;
        if (this.positionDataChannel?.isSendPathOpen?.()) return;
        if (!this.socket.connected) {
            this.socket.once('connect', () => {
                void this._ensurePositionDataChannel();
            });
            return;
        }
        if (!this.positionDataChannel) {
            this.positionDataChannel = new TenantPositionDataChannel(
                this.socket,
                () => this.currentWorld,
                () => this.myPresenceId,
            );
            this.positionDataChannel.onRemoteMotion = (motion, meta) => {
                this._applyRemoteMotion(motion, meta.peerId);
            };
        }
        const ok = await this.positionDataChannel.joinCurrentWorld();
        this.positionTransportMode = ok ? 'datachannel' : 'socket';
        if (ok) {
            console.log('[Net] position transport: datachannel');
        } else {
            console.log('[Net] position transport: socket fallback');
        }
    }

    /**
     * @param {object} motion
     * @param {string} peerSocketId
     */
    _applyRemoteMotion(motion, peerSocketId) {
        const decoded = motion?.presenceId ? motion : decodePositionMotion(
            new TextEncoder().encode(JSON.stringify(motion)),
        );
        if (!decoded?.presenceId) return;
        const avatarKey = decoded.presenceId;
        if (avatarKey === this.myPresenceId) return;
        this._mapSocketPresence(peerSocketId, decoded.presenceId);
        const rotation = decoded.quaternion || decoded.rotation;
        const name =
            this.lastPlayersSnapshot?.find((p) => p.presenceId === avatarKey)?.displayName ||
            this.lastPlayersSnapshot?.find((p) => p.id === peerSocketId)?.displayName ||
            'Guest';
        const animState = decoded.animState || 'idle';
        if (!this.playerManager.hasRemotePlayer(avatarKey)) {
            void this.playerManager
                .createRemotePlayer(avatarKey, decoded.position, name, animState, null)
                .then(() => {
                    this.playerManager.updateRemotePlayer(
                        avatarKey,
                        decoded.position,
                        rotation,
                        name,
                        animState,
                    );
                });
        } else {
            this.playerManager.updateRemotePlayer(
                avatarKey,
                decoded.position,
                rotation,
                name,
                animState,
            );
        }
    }

    _applyE2EHarnessNetworkTuning() {
        if (!isTenantE2EHarnessEnabled()) return;
        this.NO_RESPONSE_THRESHOLD_MS = 60_000;
        this.lastPongTime = Date.now();
    }

    /**
     * 切断後に engine が closed のとき socket.connect() は InvalidStateError になるため restart する
     */
    async _tryReconnect() {
        if (this._intentionalDisconnect || !this.socket || this._reconnectInFlight) return;

        if (this.socket.connected && !this._isUnresponsive()) {
            this.stopReconnectAttempts();
            return;
        }

        this._reconnectInFlight = true;
        try {
            if (this.socket.connected && this._isUnresponsive()) {
                console.warn('[Net] No server response for 3s — forcing disconnect before reconnect');
                this.positionDataChannel?.teardown();
                this.positionTransportMode = null;
                this.socket.disconnect();
            }

            if (!this.socket.connected) {
                const engineState = this.socket.io?.engine?.readyState;
                if (engineState === 'closed') {
                    console.warn('[Net] Socket engine closed — restarting connection');
                    await this.restartConnection();
                    return;
                }
                console.log('[Net] Attempting reconnect…');
                try {
                    this.socket.connect();
                } catch (err) {
                    console.warn('[Net] socket.connect() failed — restarting connection:', err);
                    await this.restartConnection();
                }
            }
        } catch (err) {
            console.warn('[Net] Reconnect attempt failed:', err);
            try {
                await this.restartConnection();
            } catch (restartErr) {
                console.warn('[Net] restartConnection after reconnect failure:', restartErr);
            }
        } finally {
            this._reconnectInFlight = false;
        }
    }

    async connect(adminEntryPromise = null) {
        this._applyE2EHarnessNetworkTuning();
        const ok = await super.connect(adminEntryPromise);
        if (!ok) return false;
        this._bindTenantPresenceHandlers();
        this.socket.on('players-update', (snapshot) => {
            const players = snapshot?.players || snapshot;
            if (!Array.isArray(players)) return;
            const inRoom = new Set();
            for (const player of players) {
                if (player.id === this.myPlayerId) continue;
                if (player.world !== this.currentWorld) continue;
                const key = this._avatarKeyForPlayer(player);
                if (player.id) {
                    this._mapSocketPresence(player.id, player.presenceId || key);
                }
                inRoom.add(key);
            }
            for (const presenceId of [...this.knownRemotePresenceIds]) {
                if (!inRoom.has(presenceId)) {
                    this._removeAvatarByPresenceId(presenceId);
                }
            }
        });
        this.socket.off('player-left');
        this.socket.on('player-left', (playerId) => {
            console.log('Player left:', playerId);
            if (playerId) {
                this._pendingRemotePlayerCreates = this._pendingRemotePlayerCreates.filter(
                    (p) => p.id !== playerId && p.id !== this.socketIdToPresenceId.get(playerId),
                );
            }
            this._removeBySocketId(String(playerId));
            this.updatePlayerCount();
        });
        void this._ensurePositionDataChannel();
        return true;
    }

    startSendingUpdates(characterController) {
        this._characterControllerForUpdates = characterController;
        if (this.updateInterval) {
            clearInterval(this.updateInterval);
        }
        this.updateInterval = setInterval(() => {
            if (!this.socket || !characterController) return;
            const updateData = this._buildPlayerUpdatePayload(characterController);
            if (!updateData) return;

            const sentDc =
                this.positionDataChannel?.isSendPathOpen?.() &&
                this.positionDataChannel.sendMotion({
                    position: updateData.position,
                    rotation: updateData.rotation,
                    quaternion: updateData.quaternion,
                    animState: updateData.animState,
                    timestamp: updateData.timestamp,
                    world: updateData.world,
                });

            if (!sentDc) {
                this.socket.emit('player-update', updateData);
            } else {
                const { position, rotation, quaternion, animState, timestamp, world, ...rest } =
                    updateData;
                if (Object.keys(rest).length > 0 || rest.adminInvisible !== undefined) {
                    this.socket.emit('player-update', {
                        ...rest,
                        timestamp,
                        world,
                        adminInvisible: updateData.adminInvisible,
                    });
                }
            }
        }, 33);
    }

    /**
     * @param {object} player
     */
    async _createRemotePlayerIfReady(player) {
        const key = this._avatarKeyForPlayer(player);
        if (player?.id) {
            this._mapSocketPresence(player.id, player.presenceId || player.id);
        }
        if (key === this.myPresenceId || player.id === this.myPlayerId) return;
        const patched = { ...player, id: key };
        return super._createRemotePlayerIfReady(patched);
    }

    changeWorld(worldId, options = {}, callback) {
        const wrapped = (err) => {
            if (!err) {
                this.positionDataChannel?.teardown();
                void this._ensurePositionDataChannel();
            }
            if (typeof callback === 'function') callback(err);
        };
        if (typeof callback === 'function') {
            super.changeWorld(worldId, options, wrapped);
        } else {
            super.changeWorld(worldId, options);
            this.positionDataChannel?.teardown();
            void this._ensurePositionDataChannel();
        }
    }

    /**
     * 表示距離内のワールド表示が完了するまでリモートアバター作成を遅延する
     * @param {boolean} ready
     */
    setWorldViewDisplayReady(ready) {
        const wasReady = this._worldViewDisplayReady;
        this._worldViewDisplayReady = !!ready;
        if (ready && !wasReady) {
            this._enqueueSnapshotRemotePlayersForCreate();
        }
    }

    /**
     * 直近 players-update スナップショットから同ワールドのリモートを作成キューへ積む
     */
    _enqueueSnapshotRemotePlayersForCreate() {
        const players = this.lastPlayersSnapshot;
        if (!Array.isArray(players) || !players.length) return;
        for (const player of players) {
            this._queueRemotePlayerCreate(player);
        }
    }

    /**
     * 遅延キューに溜まったリモートプレイヤーを作成する
     */
    async flushPendingRemotePlayers() {
        this._enqueueSnapshotRemotePlayersForCreate();
        return super.flushPendingRemotePlayers();
    }

    /**
     * Playwright / 検証用
     */
    getPositionTransportDiagnostics() {
        return {
            mode: this.positionTransportMode,
            dcReady: Boolean(this.positionDataChannel?.isReady),
            stats: this.positionDataChannel?.stats ?? null,
            myPresenceId: this.myPresenceId,
        };
    }

    setPositionSocketFallback(forced) {
        this.positionDataChannel?.setForceSocketFallback(forced);
        if (forced) {
            this.positionTransportMode = 'socket';
        } else {
            void this._ensurePositionDataChannel();
        }
    }
}