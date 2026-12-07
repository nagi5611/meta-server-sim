// lib/tenant-vc-peer.js — VC / Video VC の socket 単位ピア確保（再接続レース緩和）
import { buildVcRoomId } from './tenant-mediasoup-core.js';

/**
 * @param {import('socket.io').Socket} socket
 * @param {{ getWorldRoomId?: (s: import('socket.io').Socket) => string | null | undefined, isValidWorld: (worldId: string) => boolean }} deps
 * @param {string} [fallbackWorldId]
 * @returns {string | null}
 */
export function resolveVcWorldIdForSocket(socket, deps, fallbackWorldId = 'lobby') {
    const fromSocket = deps.getWorldRoomId?.(socket);
    const worldId =
        typeof fromSocket === 'string' && fromSocket.trim()
            ? fromSocket.trim()
            : fallbackWorldId;
    if (!deps.isValidWorld(worldId)) {
        return null;
    }
    return worldId;
}

/**
 * @param {Map<string, object>} peersMap
 * @param {string} socketId
 * @param {string} tenantId
 * @param {string} worldId
 * @returns {object}
 */
export function ensureTenantVcPeer(peersMap, socketId, tenantId, worldId) {
    const vcRoomId = buildVcRoomId(tenantId, worldId);
    let peer = peersMap.get(socketId);
    if (!peer) {
        peer = {
            roomId: vcRoomId,
            sendTransport: null,
            recvTransport: null,
            producers: new Map(),
            consumers: new Map(),
        };
        peersMap.set(socketId, peer);
        return peer;
    }
    peer.roomId = vcRoomId;
    return peer;
}