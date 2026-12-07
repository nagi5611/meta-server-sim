// lib/tenant-position-port-estimate.js — WebRtcServer 固定ポート方式の接続試算

import { resolveMediasoupWebRtcPorts } from './tenant-mediasoup-core.js';
import { getPlatformEnv } from './platform-env-config.js';

/**
 * @param {{
 *   voiceWorkers?: number,
 *   videoWorkers?: number,
 *   ports?: ReturnType<typeof resolveMediasoupWebRtcPorts>,
 * }} [opts]
 */
export function estimateWebRtcServerCapacity(opts = {}) {
    const voiceWorkers = Math.max(
        1,
        opts.voiceWorkers ?? parseInt(getPlatformEnv('MEDIASOUP_VOICE_WORKERS') || '1', 10) || 1,
    );
    const videoWorkers = Math.max(
        1,
        opts.videoWorkers ?? parseInt(getPlatformEnv('MEDIASOUP_VIDEO_WORKERS') || '1', 10) || 1,
    );
    const ports = opts.ports ?? resolveMediasoupWebRtcPorts();

    const firewallPortsToOpen = [];
    for (let i = 0; i < voiceWorkers; i++) {
        if (voiceWorkers === 1) {
            firewallPortsToOpen.push(ports.vc, ports.position);
        } else {
            firewallPortsToOpen.push(ports.vc + 2 * i, ports.vc + 2 * i + 1);
        }
    }
    for (let i = 0; i < videoWorkers; i++) {
        firewallPortsToOpen.push(ports.video + i);
    }

    return {
        model: 'webrtc-server-one-port-per-purpose',
        resolvedPorts: ports,
        voiceWorkers,
        videoWorkers,
        firewallUdpTcpSameNumber: [...new Set(firewallPortsToOpen)].sort((a, b) => a - b),
        legacyRangeCanCloseAfterMigration: {
            note: 'WebRtcTransport ごとの wide レンジは不要。既存 MIN〜MAX のうち WebRtcServer に使わない番号は閉じられる（MIN+2 以降など）',
            vcRangeExampleProd: `${ports.vcRtcMin}〜${ports.vcRtcMin + 100} のうち ${ports.vc} / ${ports.position} のみ必須`,
            videoRangeExampleProd: `${ports.videoVcRtcMin} 付近の単一ポート`,
        },
        productionDerivedWithoutNewEnv: {
            whenVcRtcMin45000: { vc: 45000, position: 45001, video: 46000 },
            whenVcRtcMin45200: { vc: 45200, position: 45201, video: 46200 },
        },
        scalingGuidance:
            'MEDIASOUP_VOICE_WORKERS>1 で voice/position ポートが連番増加。用途あたり 1 ポートを厳守するなら worker=1 推奨。',
    };
}