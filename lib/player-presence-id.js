// lib/player-presence-id.js — 安定プレイヤー ID（clientSessionId ベース）

import { normalizeClientSessionId } from './tenant-player-presence.js';

/**
 * 同一ブラウザセッションで再接続しても変わらない presence ID を返す
 * @param {unknown} clientSessionId
 * @param {string} socketId
 * @returns {string}
 */
export function resolvePresenceId(clientSessionId, socketId) {
    const normalized = normalizeClientSessionId(clientSessionId);
    if (normalized) {
        return `cs:${normalized}`;
    }
    return `sock:${String(socketId || '').trim() || 'unknown'}`;
}

/**
 * presence スナップショット突き合わせで残すべき ID セットを構築する
 * @param {Iterable<string>} presenceIds
 * @returns {Set<string>}
 */
export function buildPresenceIdSet(presenceIds) {
    return new Set(presenceIds);
}

/**
 * クライアント側: スナップショットに無い presence のリモートを列挙する
 * @param {Set<string>} knownRemotePresenceIds
 * @param {Set<string>} snapshotPresenceIds
 * @returns {string[]}
 */
export function listPresenceIdsToPrune(knownRemotePresenceIds, snapshotPresenceIds) {
    const toRemove = [];
    for (const id of knownRemotePresenceIds) {
        if (!snapshotPresenceIds.has(id)) {
            toRemove.push(id);
        }
    }
    return toRemove;
}