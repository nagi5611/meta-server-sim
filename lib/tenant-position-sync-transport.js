// lib/tenant-position-sync-transport.js — 位置同期トランスポート表示用フック（PR #120 連携）

/** @typedef {'websocket' | 'udp' | 'unknown'} PositionSyncTransportMode */

/**
 * @typedef {object} PositionSyncTransportSnapshot
 * @property {PositionSyncTransportMode} mode
 * @property {boolean} [dcReady]
 * @property {string} [detail]
 */

/**
 * @param {PositionSyncTransportMode | null | undefined} mode
 * @returns {string}
 */
export function formatPositionSyncTransportLabelJa(mode) {
    if (mode === 'udp') return 'UDP (DataChannel)';
    if (mode === 'websocket') return 'WebSocket (TCP)';
    return '—';
}

/**
 * networkManager / 手動フックから表示用スナップショットを解決する
 * @param {{
 *   getPositionTransportDiagnostics?: () => {
 *     mode?: string | null;
 *     dcReady?: boolean;
 *   };
 * } | null | undefined} networkManager
 * @param {PositionSyncTransportSnapshot | null} [manualSnapshot]
 * @returns {PositionSyncTransportSnapshot}
 */
export function resolvePositionSyncTransportSnapshot(networkManager, manualSnapshot = null) {
    if (manualSnapshot?.mode && manualSnapshot.mode !== 'unknown') {
        return manualSnapshot;
    }
    if (typeof networkManager?.getPositionTransportDiagnostics === 'function') {
        const diag = networkManager.getPositionTransportDiagnostics();
        if (diag?.dcReady && (diag.mode === 'datachannel' || diag.mode === 'udp')) {
            return { mode: 'udp', dcReady: true, detail: 'datachannel' };
        }
        if (diag?.mode === 'socket' || diag?.mode === 'websocket') {
            return { mode: 'websocket', dcReady: false, detail: 'socket.io' };
        }
    }
    return { mode: 'websocket', dcReady: false, detail: 'socket.io-default' };
}

/**
 * ブラウザ向けグローバルフック（PR #120 の DataChannel 層が任意で呼ぶ）
 * @param {PositionSyncTransportSnapshot} snapshot
 */
export function applyTenantPositionSyncTransportHook(snapshot) {
    if (typeof globalThis === 'undefined') return;
    if (!globalThis.__tenantPositionSyncTransport) {
        globalThis.__tenantPositionSyncTransport = { snapshot: null };
    }
    globalThis.__tenantPositionSyncTransport.snapshot = snapshot;
}

/**
 * @returns {PositionSyncTransportSnapshot | null}
 */
export function readTenantPositionSyncTransportHook() {
    if (typeof globalThis === 'undefined') return null;
    const snap = globalThis.__tenantPositionSyncTransport?.snapshot;
    if (!snap || typeof snap !== 'object') return null;
    return snap;
}