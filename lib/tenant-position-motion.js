// lib/tenant-position-motion.js — 位置 DataChannel ペイロードの符号化

/**
 * @typedef {{ presenceId: string, position: {x:number,y:number,z:number}, rotation?: object, quaternion?: object, animState?: string, timestamp: number, world?: string }} PositionMotionPayload
 */

/**
 * @param {PositionMotionPayload} payload
 * @returns {Uint8Array}
 */
export function encodePositionMotion(payload) {
    const json = JSON.stringify(payload);
    return new TextEncoder().encode(json);
}

/**
 * @param {Uint8Array | Buffer | ArrayBuffer} raw
 * @returns {PositionMotionPayload | null}
 */
export function decodePositionMotion(raw) {
    try {
        const bytes =
            raw instanceof ArrayBuffer
                ? new Uint8Array(raw)
                : raw instanceof Uint8Array
                  ? raw
                  : Buffer.isBuffer(raw)
                    ? new Uint8Array(raw)
                    : null;
        if (!bytes) return null;
        const text = new TextDecoder().decode(bytes);
        const data = JSON.parse(text);
        if (!data || typeof data.presenceId !== 'string') return null;
        if (!data.position || typeof data.position !== 'object') return null;
        const { x, y, z } = data.position;
        if (![x, y, z].every((n) => typeof n === 'number' && Number.isFinite(n))) return null;
        if (typeof data.timestamp !== 'number' || !Number.isFinite(data.timestamp)) return null;
        return data;
    } catch {
        return null;
    }
}

/**
 * サーバー側プレイヤー状態へ DC モーションをマージする
 * @param {object} player
 * @param {PositionMotionPayload} motion
 */
export function applyPositionMotionToPlayer(player, motion) {
    const incomingTimestamp = motion.timestamp || Date.now();
    if (incomingTimestamp <= (player.timestamp || 0)) return false;

    player.position = { x: motion.position.x, y: motion.position.y, z: motion.position.z };
    if (motion.rotation) player.rotation = motion.rotation;
    if (motion.quaternion) player.quaternion = motion.quaternion;
    if (motion.animState !== undefined) player.animState = motion.animState;
    if (motion.world) player.world = motion.world;
    player.timestamp = incomingTimestamp;
    player.lastMotionAt = Date.now();
    return true;
}