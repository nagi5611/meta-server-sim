// public/js/tenant-vc-transport-stats.js — VC WebRTC トランスポート概要

import { summarizeVcTransportFromRtcStats } from '../../lib/tenant-room-presence-overlay-format.js';

/**
 * mediasoup Transport から RTCPeerConnection を best-effort で取得
 * @param {import('mediasoup-client').types.Transport | null | undefined} transport
 * @returns {RTCPeerConnection | null}
 */
function getPeerConnectionFromTransport(transport) {
    if (!transport) return null;
    const handler = transport._handler;
    const pc = handler?._pc ?? handler?._nativeRtpCapabilities?.pc;
    if (pc && typeof pc.getStats === 'function') return pc;
    return null;
}

/**
 * @param {import('../../../metaverse-simple/public/js/voice-chat-manager.js').default | null | undefined} voiceChatManager
 * @returns {Promise<{ labelJa: string; protocol: string | null; relay: boolean | null } | null>}
 */
export async function readVcTransportSummary(voiceChatManager) {
    if (!voiceChatManager?.isJoined) return null;
    const transport = voiceChatManager.sendTransport || voiceChatManager.recvTransport;
    const pc = getPeerConnectionFromTransport(transport);
    if (!pc) {
        const state = transport?.connectionState || 'unknown';
        return { labelJa: `VC: ${state}`, protocol: null, relay: null };
    }
    try {
        const stats = await pc.getStats();
        const summary = summarizeVcTransportFromRtcStats(stats);
        if (summary) return summary;
    } catch (e) {
        console.warn('[tenant-vc-transport] getStats failed:', e);
    }
    return { labelJa: 'VC: —', protocol: null, relay: null };
}