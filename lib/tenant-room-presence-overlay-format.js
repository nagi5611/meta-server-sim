// lib/tenant-room-presence-overlay-format.js — テナント在室オーバーレイの純関数

import {
    formatPositionSyncTransportLabelJa,
    resolvePositionSyncTransportSnapshot,
} from './tenant-position-sync-transport.js';

/**
 * @typedef {'connected' | 'connecting' | 'reconnecting' | 'disconnected'} SocketUiState
 */

/**
 * @param {{
 *   pingMs?: number | null;
 *   noResponse?: boolean;
 *   connecting?: boolean;
 *   reconnecting?: boolean;
 * } | null | undefined} pingStatus
 * @param {boolean} socketConnected
 * @returns {{ state: SocketUiState; labelJa: string; pingText: string }}
 */
export function formatConnectionStatusForOverlay(pingStatus, socketConnected) {
    const reconnecting = Boolean(pingStatus?.reconnecting);
    const connecting = Boolean(pingStatus?.connecting);

    if (!socketConnected) {
        if (reconnecting || connecting) {
            return {
                state: 'reconnecting',
                labelJa: '再接続中',
                pingText: '—',
            };
        }
        return {
            state: 'disconnected',
            labelJa: '切断',
            pingText: '—',
        };
    }

    if (connecting && !reconnecting) {
        return {
            state: 'connecting',
            labelJa: '接続中',
            pingText: '—',
        };
    }

    if (reconnecting) {
        return {
            state: 'reconnecting',
            labelJa: '再接続中',
            pingText: '—',
        };
    }

    if (pingStatus?.noResponse) {
        return {
            state: 'connected',
            labelJa: '接続済み（応答待ち）',
            pingText: '—',
        };
    }

    const pingMs = pingStatus?.pingMs;
    const pingText =
        typeof pingMs === 'number' && Number.isFinite(pingMs) ? `${Math.round(pingMs)} ms` : '—';

    return {
        state: 'connected',
        labelJa: '接続済み',
        pingText,
    };
}

/**
 * @param {string | null | undefined} username
 * @param {string | null | undefined} displayName
 * @returns {string}
 */
export function pickPresenceDisplayName(username, displayName) {
    const d = typeof displayName === 'string' ? displayName.trim() : '';
    if (d) return d;
    const u = typeof username === 'string' ? username.trim() : '';
    return u || 'ゲスト';
}

/**
 * @param {Array<{ id?: string; username?: string; displayName?: string }>} players
 * @param {string | null | undefined} myPlayerId
 * @returns {Array<{ id: string; label: string; isSelf: boolean }>}
 */
export function buildPresenceUserRows(players, myPlayerId) {
    const list = Array.isArray(players) ? players : [];
    const rows = list
        .filter((p) => p && typeof p.id === 'string' && p.id.length > 0)
        .map((p) => {
            const isSelf = Boolean(myPlayerId && p.id === myPlayerId);
            const base = pickPresenceDisplayName(p.username, p.displayName);
            return {
                id: p.id,
                label: isSelf ? `${base}（あなた）` : base,
                isSelf,
            };
        });

    rows.sort((a, b) => {
        if (a.isSelf !== b.isSelf) return a.isSelf ? -1 : 1;
        return a.label.localeCompare(b.label, 'ja');
    });
    return rows;
}

/**
 * @param {unknown} networkManager
 * @param {import('./tenant-position-sync-transport.js').PositionSyncTransportSnapshot | null} [hookSnapshot]
 * @returns {string}
 */
export function formatPositionTransportLine(networkManager, hookSnapshot = null) {
    const snap = resolvePositionSyncTransportSnapshot(networkManager, hookSnapshot);
    return formatPositionSyncTransportLabelJa(snap.mode);
}

/**
 * WebRTC stats の candidate-pair から VC 表示行を組み立てる
 * @param {Map<string, object> | Iterable<[string, object]>} statsMap
 * @returns {{ labelJa: string; protocol: string | null; relay: boolean | null } | null}
 */
export function summarizeVcTransportFromRtcStats(statsMap) {
    const stats =
        statsMap instanceof Map ? statsMap : new Map(statsMap);
    let selectedPair = null;
    for (const stat of stats.values()) {
        if (stat.type === 'transport' && stat.selectedCandidatePairId) {
            selectedPair = stats.get(stat.selectedCandidatePairId);
            if (selectedPair) break;
        }
    }
    if (!selectedPair) {
        for (const stat of stats.values()) {
            if (stat.type === 'candidate-pair' && stat.selected) {
                selectedPair = stat;
                break;
            }
        }
    }
    if (!selectedPair) return null;

    const local = stats.get(selectedPair.localCandidateId);
    const protocolRaw = local?.protocol || local?.candidateType;
    const protocol =
        typeof protocolRaw === 'string' ? protocolRaw.toLowerCase() : null;
    const relay =
        typeof local?.candidateType === 'string'
            ? local.candidateType === 'relay'
            : typeof local?.relayProtocol === 'string'
              ? true
              : null;

    const protoLabel =
        protocol === 'udp' ? 'UDP' : protocol === 'tcp' ? 'TCP' : protocol ? protocol.toUpperCase() : '—';
    const relayLabel =
        relay === true ? 'リレー' : relay === false ? '直接' : '—';

    return {
        protocol: protocol,
        relay: relay,
        labelJa: `VC: ${protoLabel}${relay !== null ? ` / ${relayLabel}` : ''}`,
    };
}