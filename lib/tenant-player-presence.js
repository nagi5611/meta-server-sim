// lib/tenant-player-presence.js — ルーム内プレイヤー一覧の整合・重複セッション除去

/** report-ping が途切れた接続をルームから外すまでの猶予（NetworkManager の 30s 切断に合わせる） */
export const PLAYER_STALE_PING_REMOVE_MS = 45000;

/**
 * モーション（DC または player-update）が途切れたらアバター掃除の対象にするまでの猶予。
 * 30Hz 更新 × 6s ≈ 180 フレーム分。タブバックグラウンドや一瞬の UDP 欠落は吸収し、
 * 旧 PING_STALE 15s より早くゾンビを消す。
 */
export const PLAYER_MOTION_STALE_MS = 6000;

/** 在室者一覧スナップショットを送る間隔（クライアント自己修復用） */
export const ROOM_PRESENCE_SNAPSHOT_INTERVAL_MS = 3000;

/**
 * クライアントが Socket auth で送る永続セッション ID を正規化する
 * @param {unknown} value
 * @returns {string | null}
 */
export function normalizeClientSessionId(value) {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    if (trimmed.length < 8 || trimmed.length > 64) return null;
    if (!/^[a-zA-Z0-9_-]+$/.test(trimmed)) return null;
    return trimmed;
}

/**
 * ping 報告が古すぎてゾンビ扱いにするか
 * @param {object | undefined} player
 * @param {number} now
 * @param {number} [maxAgeMs]
 * @returns {boolean}
 */
/**
 * 位置・姿勢の最終更新が古すぎるか
 * @param {object | undefined} player
 * @param {number} now
 * @param {number} [maxAgeMs]
 * @returns {boolean}
 */
export function isPlayerMotionStale(player, now, maxAgeMs = PLAYER_MOTION_STALE_MS) {
    if (!player || player.lastMotionAt == null || typeof player.lastMotionAt !== 'number') {
        return false;
    }
    return now - player.lastMotionAt > maxAgeMs;
}

export function isPlayerPingStale(player, now, maxAgeMs = PLAYER_STALE_PING_REMOVE_MS) {
    if (!player || player.pingReportedAt == null || typeof player.pingReportedAt !== 'number') {
        return false;
    }
    return now - player.pingReportedAt > maxAgeMs;
}

/**
 * ルーム状態から除去すべき socket ID を列挙する（純粋関数）
 * @param {{ players: Map<string, object> }} roomState
 * @param {{ isSocketConnected: (socketId: string) => boolean, now: number, maxPingAgeMs?: number }} ctx
 * @returns {Array<{ socketId: string, reason: 'disconnected' | 'stale_ping' | 'stale_motion' }>}
 */
export function collectPlayersToPrune(roomState, ctx) {
    const maxPingAgeMs = ctx.maxPingAgeMs ?? PLAYER_STALE_PING_REMOVE_MS;
    const maxMotionAgeMs = ctx.maxMotionAgeMs ?? PLAYER_MOTION_STALE_MS;
    const toRemove = [];
    for (const [socketId, player] of roomState.players.entries()) {
        if (!ctx.isSocketConnected(socketId)) {
            toRemove.push({ socketId, reason: 'disconnected' });
            continue;
        }
        if (isPlayerMotionStale(player, ctx.now, maxMotionAgeMs)) {
            toRemove.push({ socketId, reason: 'stale_motion' });
            continue;
        }
        if (isPlayerPingStale(player, ctx.now, maxPingAgeMs)) {
            toRemove.push({ socketId, reason: 'stale_ping' });
        }
    }
    return toRemove;
}

/**
 * ルーム在室者の presence スナップショット行を組み立てる
 * @param {{ players: Map<string, object> }} roomState
 * @returns {Array<{ socketId: string, presenceId: string, username: string, world: string }>}
 */
/**
 * players-update 用: DC 利用者には高頻度フィールドを省略可能
 * @param {object} player
 * @param {{ omitHighFrequency: boolean }} opts
 * @returns {object}
 */
export function serializePlayerMotionFields(player, opts = { omitHighFrequency: false }) {
    if (opts.omitHighFrequency) {
        return {
            animState: undefined,
            position: undefined,
            rotation: undefined,
            quaternion: undefined,
        };
    }
    return {
        position: player.position,
        rotation: player.rotation,
        quaternion: player.quaternion,
        animState: player.animState,
    };
}

export function buildRoomPresenceSnapshotRows(roomState) {
    const rows = [];
    for (const [socketId, player] of roomState.players.entries()) {
        if (!player?.presenceId) continue;
        rows.push({
            socketId,
            presenceId: String(player.presenceId),
            username: String(player.username || 'Guest'),
            world: String(player.world || 'lobby'),
        });
    }
    return rows;
}

/**
 * 同一 clientSessionId の他ソケット ID を列挙（keep を除く）
 * @param {Map<string, Map<string, { players: Map<string, object> }>>} tenantRoomStates
 * @param {string} tenantId
 * @param {string} keepSocketId
 * @param {string} clientSessionId
 * @returns {Array<{ roomId: string, socketId: string }>}
 */
/**
 * 同一 presenceId の他ソケット ID を列挙（keep を除く）
 * @param {Map<string, Map<string, { players: Map<string, object> }>>} tenantRoomStates
 * @param {string} tenantId
 * @param {string} keepSocketId
 * @param {string} presenceId
 * @returns {Array<{ roomId: string, socketId: string }>}
 */
export function findDuplicatePresenceSockets(tenantRoomStates, tenantId, keepSocketId, presenceId) {
    const byTenant = tenantRoomStates.get(tenantId);
    if (!byTenant || !presenceId) return [];

    const hits = [];
    for (const [roomId, roomState] of byTenant.entries()) {
        for (const [socketId, player] of roomState.players.entries()) {
            if (socketId === keepSocketId) continue;
            if (player?.presenceId === presenceId) {
                hits.push({ roomId, socketId });
            }
        }
    }
    return hits;
}

export function findDuplicateClientSessionSockets(tenantRoomStates, tenantId, keepSocketId, clientSessionId) {
    const byTenant = tenantRoomStates.get(tenantId);
    if (!byTenant) return [];

    const hits = [];
    for (const [roomId, roomState] of byTenant.entries()) {
        for (const [socketId, player] of roomState.players.entries()) {
            if (socketId === keepSocketId) continue;
            if (player?.clientSessionId === clientSessionId) {
                hits.push({ roomId, socketId });
            }
        }
    }
    return hits;
}

/**
 * 同一表示名（Guest 以外）の他ソケット ID を列挙
 * @param {Map<string, Map<string, { players: Map<string, object> }>>} tenantRoomStates
 * @param {string} tenantId
 * @param {string} keepSocketId
 * @param {string} displayName
 * @returns {Array<{ roomId: string, socketId: string }>}
 */
export function findDuplicateUsernameSockets(tenantRoomStates, tenantId, keepSocketId, displayName) {
    const normalized = String(displayName ?? '').trim();
    if (!normalized || normalized === 'Guest') return [];

    const byTenant = tenantRoomStates.get(tenantId);
    if (!byTenant) return [];

    const hits = [];
    for (const [roomId, roomState] of byTenant.entries()) {
        for (const [socketId, player] of roomState.players.entries()) {
            if (socketId === keepSocketId) continue;
            const other = String(player?.username ?? 'Guest').trim() || 'Guest';
            if (other === normalized) {
                hits.push({ roomId, socketId });
            }
        }
    }
    return hits;
}
