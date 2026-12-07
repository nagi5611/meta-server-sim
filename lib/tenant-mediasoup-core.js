// lib/tenant-mediasoup-core.js — mediasoup ワーカー・WebRtcServer（用途ごと固定ポート）・ルータ

import os from 'node:os';
import mediasoup from 'mediasoup';
import { getPlatformEnv } from './platform-env-config.js';
import {
    deriveMediasoupWebRtcPortsFromEnv,
    planMediasoupPortLayout,
} from './tenant-mediasoup-port-layout.js';

export { deriveMediasoupWebRtcPortsFromEnv } from './tenant-mediasoup-port-layout.js';
export { planMediasoupPortLayout, validateMediasoupPortLayout } from './tenant-mediasoup-port-layout.js';

const MEDIASOUP_ANNOUNCED_IP = getPlatformEnv('MEDIASOUP_ANNOUNCED_IP') || undefined;
const MEDIASOUP_ANNOUNCED_LAN_IP = String(getPlatformEnv('MEDIASOUP_ANNOUNCED_LAN_IP') || '').trim();
const MEDIASOUP_ENABLE_LOCALHOST =
    getPlatformEnv('MEDIASOUP_ENABLE_LOCALHOST') === '1' ||
    process.env.NODE_ENV !== 'production';

/**
 * @param {string} key
 * @param {number} fallback
 * @returns {number}
 */
function readPortEnv(key, fallback) {
    const raw = getPlatformEnv(key);
    if (raw != null && String(raw).trim() !== '') {
        const n = parseInt(String(raw), 10);
        if (Number.isFinite(n) && n > 0 && n <= 65535) return n;
    }
    return fallback;
}

const VC_RTC_MIN_PORT = readPortEnv('VC_RTC_MIN_PORT', 10000);
const VC_RTC_MAX_PORT = readPortEnv('VC_RTC_MAX_PORT', 10100);
const VIDEO_VC_RTC_MIN_PORT = readPortEnv('VIDEO_VC_RTC_MIN_PORT', 30000);
const VIDEO_VC_RTC_MAX_PORT = readPortEnv('VIDEO_VC_RTC_MAX_PORT', 31000);

/**
 * WebRtcServer 単一ポート（未設定時は既存 VC_RTC_MIN_PORT / VIDEO_VC_RTC_MIN_PORT から導出）
 * @returns {{ vc: number, position: number, video: number, vcRtcMin: number, videoVcRtcMin: number }}
 */
export function resolveMediasoupWebRtcPorts() {
    return deriveMediasoupWebRtcPortsFromEnv({
        VC_RTC_MIN_PORT: String(VC_RTC_MIN_PORT),
        VC_RTC_MAX_PORT: String(VC_RTC_MAX_PORT),
        VIDEO_VC_RTC_MIN_PORT: String(VIDEO_VC_RTC_MIN_PORT),
        VIDEO_VC_RTC_MAX_PORT: String(VIDEO_VC_RTC_MAX_PORT),
        VC_WEBRTC_PORT: getPlatformEnv('VC_WEBRTC_PORT') ?? undefined,
        POSITION_WEBRTC_PORT: getPlatformEnv('POSITION_WEBRTC_PORT') ?? undefined,
        VIDEO_VC_WEBRTC_PORT: getPlatformEnv('VIDEO_VC_WEBRTC_PORT') ?? undefined,
    });
}

const _resolvedPorts = resolveMediasoupWebRtcPorts();
export const VC_WEBRTC_PORT = _resolvedPorts.vc;
export const POSITION_WEBRTC_PORT = _resolvedPorts.position;
export const VIDEO_VC_WEBRTC_PORT = _resolvedPorts.video;

const MEDIASOUP_VOICE_WORKERS = (() => {
    const n = parseInt(getPlatformEnv('MEDIASOUP_VOICE_WORKERS') || '1', 10);
    return Math.max(1, Math.min(4, Number.isFinite(n) ? n : 1));
})();

const MEDIASOUP_VIDEO_WORKERS = (() => {
    const n = parseInt(getPlatformEnv('MEDIASOUP_VIDEO_WORKERS') || '1', 10);
    return Math.max(1, Math.min(4, Number.isFinite(n) ? n : 1));
})();

if (process.env.NODE_ENV === 'production' && !MEDIASOUP_ANNOUNCED_IP) {
    console.warn(
        '[VC] NODE_ENV=production but MEDIASOUP_ANNOUNCED_IP is not set. ' +
            'External WebRTC clients may fail to connect. ' +
            'Set MEDIASOUP_ANNOUNCED_IP to your public IP or domain.',
    );
}

if (MEDIASOUP_VOICE_WORKERS > 1) {
    console.warn(
        `[mediasoup] MEDIASOUP_VOICE_WORKERS=${MEDIASOUP_VOICE_WORKERS}: worker i は ` +
            `VC_WEBRTC_PORT+2*i / +2*i+1（連続ペア）を使用します。`,
    );
}

/**
 * 公衆 announced と LAN・localhost を含む listen 方針（buildMediasoupListenIps と同じ IP 方針）
 * @returns {{ ip: string, announcedAddress?: string }[]}
 */
export function buildMediasoupAnnouncedEndpoints() {
    const endpoints = [{ ip: '0.0.0.0', announcedAddress: MEDIASOUP_ANNOUNCED_IP || undefined }];
    if (MEDIASOUP_ANNOUNCED_LAN_IP) {
        endpoints.push({
            ip: MEDIASOUP_ANNOUNCED_LAN_IP,
            announcedAddress: MEDIASOUP_ANNOUNCED_LAN_IP,
        });
    }
    if (MEDIASOUP_ENABLE_LOCALHOST) {
        endpoints.push({ ip: '127.0.0.1', announcedAddress: '127.0.0.1' });
    }
    return endpoints;
}

/**
 * @deprecated announced-ip-sync / 旧コード互換
 * @returns {{ ip: string, announcedIp?: string }[]}
 */
export function buildMediasoupListenIps() {
    return buildMediasoupAnnouncedEndpoints().map((e) => ({
        ip: e.ip,
        announcedIp: e.announcedAddress,
    }));
}

/**
 * WebRtcServer 用 listenInfos（UDP/TCP 同一ポート）
 * @param {number} port
 * @returns {import('mediasoup').types.TransportListenInfo[]}
 */
/**
 * WebRtcServer 用: 0.0.0.0 と LAN IP を同一ポートに同時 bind すると uv_udp_bind EADDRINUSE になるため LAN 優先
 * @returns {{ ip: string, announcedAddress?: string }[]}
 */
export function buildWebRtcServerEndpoints() {
    if (MEDIASOUP_ANNOUNCED_LAN_IP) {
        const endpoints = [
            {
                ip: MEDIASOUP_ANNOUNCED_LAN_IP,
                announcedAddress: MEDIASOUP_ANNOUNCED_IP || MEDIASOUP_ANNOUNCED_LAN_IP,
            },
        ];
        // 0.0.0.0 併用は EADDRINUSE だが LAN + loopback は別 IF。本番 NODE_ENV でも同一ホスト E2E / ローカル VC が通る。
        if (
            MEDIASOUP_ENABLE_LOCALHOST ||
            getPlatformEnv('MEDIASOUP_WEBRTC_LOOPBACK') !== '0'
        ) {
            endpoints.push({ ip: '127.0.0.1', announcedAddress: '127.0.0.1' });
        }
        return endpoints;
    }
    return buildMediasoupAnnouncedEndpoints();
}

export function buildWebRtcServerListenInfos(port) {
    const infos = [];
    for (const endpoint of buildWebRtcServerEndpoints()) {
        infos.push({
            protocol: 'udp',
            ip: endpoint.ip,
            port,
            announcedAddress: endpoint.announcedAddress,
        });
        infos.push({
            protocol: 'tcp',
            ip: endpoint.ip,
            port,
            announcedAddress: endpoint.announcedAddress,
        });
    }
    return infos;
}

export const VIDEO_VC_MAX_PRODUCERS_PER_ROOM = parseInt(
    getPlatformEnv('VIDEO_VC_MAX_PRODUCERS_PER_ROOM') || '10',
    10,
);

const VC_MAX_MEDIASOUP_ROUTERS = (() => {
    const n = parseInt(getPlatformEnv('VC_MAX_ROUTERS') || '128', 10);
    const v = Number.isFinite(n) && n > 0 ? n : 128;
    return Math.max(4, Math.min(4096, v));
})();

/** @type {ReturnType<typeof planMediasoupPortLayout> | null} */
let cachedPortLayout = null;

function getPortLayout() {
    if (!cachedPortLayout) {
        cachedPortLayout = planMediasoupPortLayout(
            {
                VC_RTC_MIN_PORT: String(VC_RTC_MIN_PORT),
                VC_RTC_MAX_PORT: String(VC_RTC_MAX_PORT),
                VIDEO_VC_RTC_MIN_PORT: String(VIDEO_VC_RTC_MIN_PORT),
                VIDEO_VC_RTC_MAX_PORT: String(VIDEO_VC_RTC_MAX_PORT),
                VC_WEBRTC_PORT: getPlatformEnv('VC_WEBRTC_PORT') ?? undefined,
                POSITION_WEBRTC_PORT: getPlatformEnv('POSITION_WEBRTC_PORT') ?? undefined,
                VIDEO_VC_WEBRTC_PORT: getPlatformEnv('VIDEO_VC_WEBRTC_PORT') ?? undefined,
            },
            MEDIASOUP_VOICE_WORKERS,
            MEDIASOUP_VIDEO_WORKERS,
        );
    }
    return cachedPortLayout;
}

export const mediasoupConfig = {
    router: {
        mediaCodecs: [
            {
                kind: 'audio',
                mimeType: 'audio/opus',
                clockRate: 48000,
                channels: 2,
            },
        ],
    },
    webRtcTransport: {
        maxIncomingBitrate: 150000,
        initialAvailableOutgoingBitrate: 600000,
    },
};

export const videoVcMediasoupConfig = {
    router: {
        mediaCodecs: [
            { kind: 'audio', mimeType: 'audio/opus', clockRate: 48000, channels: 2 },
            {
                kind: 'video',
                mimeType: 'video/VP8',
                clockRate: 90000,
                rtcpFeedback: [
                    { type: 'nack' },
                    { type: 'nack', parameter: 'pli' },
                    { type: 'ccm', parameter: 'fir' },
                    { type: 'goog-remb' },
                    { type: 'transport-cc' },
                ],
            },
            {
                kind: 'video',
                mimeType: 'video/H264',
                clockRate: 90000,
                parameters: { 'level-asymmetry-allowed': 1 },
                rtcpFeedback: [
                    { type: 'nack' },
                    { type: 'nack', parameter: 'pli' },
                    { type: 'ccm', parameter: 'fir' },
                    { type: 'goog-remb' },
                    { type: 'transport-cc' },
                ],
            },
        ],
    },
    webRtcTransport: {
        maxIncomingBitrate: 5000000,
    },
};

export const MAX_ACTIVE_PRODUCERS_PER_ROOM = 10;

/**
 * @typedef {object} VoiceWorkerBundle
 * @property {import('mediasoup').types.Worker} worker
 * @property {import('mediasoup').types.WebRtcServer} voiceWebRtcServer
 * @property {import('mediasoup').types.WebRtcServer} positionWebRtcServer
 * @property {number} voicePort
 * @property {number} positionPort
 */

/**
 * @typedef {object} VideoWorkerBundle
 * @property {import('mediasoup').types.Worker} worker
 * @property {import('mediasoup').types.WebRtcServer} videoWebRtcServer
 * @property {number} videoPort
 */

/** @type {VoiceWorkerBundle[]} */
const voiceWorkerBundles = [];
let nextVoiceWorkerIndex = 0;

/** @type {VideoWorkerBundle[]} */
const videoWorkerBundles = [];
let nextVideoWorkerIndex = 0;

/** @type {Map<string, import('mediasoup').types.Router>} */
const vcRouters = new Map();

/** @type {Map<string, VoiceWorkerBundle>} */
const vcRouterBundles = new Map();

/** @type {Map<string, import('mediasoup').types.Router>} */
const videoVcRouters = new Map();

/** @type {Map<string, VideoWorkerBundle>} */
const videoRouterBundles = new Map();

let cachedIceServers = null;
let iceServersExpiry = 0;

/**
 * @param {string} tenantId
 * @param {string} worldId
 * @returns {string}
 */
export function buildVcRoomId(tenantId, worldId) {
    return `${tenantId}:${worldId}`;
}

/**
 * @param {string} vcRoomId
 * @param {string} tenantId
 * @returns {string | null}
 */
export function parseWorldIdFromVcRoom(vcRoomId, tenantId) {
    const prefix = `${tenantId}:`;
    if (typeof vcRoomId !== 'string' || !vcRoomId.startsWith(prefix)) {
        return null;
    }
    const worldId = vcRoomId.slice(prefix.length);
    return worldId || null;
}

/**
 * @param {import('mediasoup').types.Router} router
 * @returns {VoiceWorkerBundle | undefined}
 */
export function getVoiceBundleForRouter(router) {
    return vcRouterBundles.get(router.id);
}

/**
 * @param {import('mediasoup').types.Router} router
 * @returns {VideoWorkerBundle | undefined}
 */
export function getVideoBundleForRouter(router) {
    return videoRouterBundles.get(router.id);
}

/**
 * @param {import('mediasoup').types.Router} router
 * @param {'voice' | 'position'} purpose
 * @param {Record<string, unknown>} [extra]
 */
export async function createVoicePlaneWebRtcTransport(router, purpose, extra = {}) {
    const bundle = getVoiceBundleForRouter(router);
    if (!bundle) {
        throw new Error('router_bundle_missing');
    }
    const webRtcServer =
        purpose === 'voice' ? bundle.voiceWebRtcServer : bundle.positionWebRtcServer;
    return router.createWebRtcTransport({
        ...mediasoupConfig.webRtcTransport,
        ...extra,
        webRtcServer,
        enableUdp: true,
        enableTcp: true,
        preferUdp: true,
    });
}

/**
 * @param {import('mediasoup').types.Router} router
 * @param {Record<string, unknown>} [extra]
 */
export async function createVideoVcWebRtcTransport(router, extra = {}) {
    const bundle = getVideoBundleForRouter(router);
    if (!bundle) {
        throw new Error('video_router_bundle_missing');
    }
    return router.createWebRtcTransport({
        ...videoVcMediasoupConfig.webRtcTransport,
        ...extra,
        webRtcServer: bundle.videoWebRtcServer,
        enableUdp: true,
        enableTcp: true,
        preferUdp: true,
    });
}

async function fetchCloudflareIceServers() {
    const apiToken = getPlatformEnv('CLOUDFLARE_TURN_API_TOKEN');
    const keyId = getPlatformEnv('CLOUDFLARE_TURN_KEY_ID');

    if (!apiToken || !keyId) {
        console.log('[VC] Cloudflare TURN not configured (missing API_TOKEN or KEY_ID)');
        return null;
    }

    try {
        const response = await fetch(
            `https://rtc.live.cloudflare.com/v1/turn/keys/${keyId}/credentials/generate-ice-servers`,
            {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${apiToken}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ ttl: 86400 }),
            },
        );

        if (!response.ok) {
            throw new Error(`Cloudflare API error: ${response.status}`);
        }

        const data = await response.json();
        console.log('[VC] Cloudflare ICE servers fetched successfully');
        return data.iceServers;
    } catch (error) {
        console.error('[VC] Failed to fetch Cloudflare ICE servers:', error);
        return null;
    }
}

export async function getIceServers() {
    const now = Date.now();

    if (cachedIceServers && now < iceServersExpiry) {
        return cachedIceServers;
    }

    const cloudflareServers = await fetchCloudflareIceServers();

    if (cloudflareServers) {
        cachedIceServers = cloudflareServers;
        iceServersExpiry = now + 23 * 60 * 60 * 1000;
        console.log('[VC] Using Cloudflare ICE servers');
        return cachedIceServers;
    }

    console.log('[VC] Using fallback STUN only');
    return [{ urls: ['stun:stun.l.google.com:19302'] }];
}

/**
 * @returns {VoiceWorkerBundle}
 */
function getNextVoiceWorkerBundle() {
    const bundle = voiceWorkerBundles[nextVoiceWorkerIndex];
    nextVoiceWorkerIndex = (nextVoiceWorkerIndex + 1) % voiceWorkerBundles.length;
    return bundle;
}

/**
 * @returns {VideoWorkerBundle}
 */
function getNextVideoWorkerBundle() {
    const bundle = videoWorkerBundles[nextVideoWorkerIndex];
    nextVideoWorkerIndex = (nextVideoWorkerIndex + 1) % videoWorkerBundles.length;
    return bundle;
}

async function createVoicePlaneWorkers() {
    const layout = getPortLayout();
    console.log(
        `Creating ${layout.voiceWorkers} voice+position mediasoup worker(s) ` +
            `(WebRtcServer voice/position from ${layout.derived.vc}, internal RTC after reserved block)...`,
    );

    for (let i = 0; i < layout.voiceWorkers; i++) {
        const { voicePort, positionPort, rtcMinPort, rtcMaxPort } = layout.voicePlanes[i];

        const worker = await mediasoup.createWorker({
            rtcMinPort: rtcMinPort,
            rtcMaxPort: rtcMaxPort,
            logLevel: 'warn',
            logTags: ['info', 'ice', 'dtls', 'rtp', 'srtp', 'rtcp', 'sctp', 'message'],
        });

        worker.on('died', () => {
            console.error(`mediasoup voice worker ${worker.pid} died, exiting in 2s...`);
            setTimeout(() => process.exit(1), 2000);
        });

        const voiceWebRtcServer = await worker.createWebRtcServer({
            listenInfos: buildWebRtcServerListenInfos(voicePort),
            appData: { purpose: 'voice', port: voicePort },
        });

        const positionWebRtcServer = await worker.createWebRtcServer({
            listenInfos: buildWebRtcServerListenInfos(positionPort),
            appData: { purpose: 'position', port: positionPort },
        });

        voiceWorkerBundles.push({
            worker,
            voiceWebRtcServer,
            positionWebRtcServer,
            voicePort,
            positionPort,
        });

        console.log(
            `mediasoup voice worker ${i + 1} [pid: ${worker.pid}] ` +
                `WebRtcServer voice:${voicePort} position:${positionPort} ` +
                `workerRTC ${rtcMinPort}-${rtcMaxPort}`,
        );
    }
}

async function createVideoVcWorkers() {
    const layout = getPortLayout();
    console.log(
        `Creating ${layout.videoWorkers} video VC worker(s) (WebRtcServer from ${layout.derived.video})...`,
    );

    for (let i = 0; i < layout.videoWorkers; i++) {
        const { videoPort, rtcMinPort, rtcMaxPort } = layout.videoPlanes[i];

        const worker = await mediasoup.createWorker({
            rtcMinPort: rtcMinPort,
            rtcMaxPort: rtcMaxPort,
            logLevel: 'warn',
            logTags: ['info', 'ice', 'dtls', 'rtp', 'srtp', 'rtcp'],
        });

        worker.on('died', () => {
            console.error(`[Video VC] mediasoup worker ${worker.pid} died, exiting in 2s...`);
            setTimeout(() => process.exit(1), 2000);
        });

        const videoWebRtcServer = await worker.createWebRtcServer({
            listenInfos: buildWebRtcServerListenInfos(videoPort),
            appData: { purpose: 'video', port: videoPort },
        });

        videoWorkerBundles.push({ worker, videoWebRtcServer, videoPort });
        console.log(
            `[Video VC] worker ${i + 1} [pid: ${worker.pid}] WebRtcServer video:${videoPort} ` +
                `workerRTC ${rtcMinPort}-${rtcMaxPort}`,
        );
    }
}

/** @type {Promise<void> | null} */
let workerInitInFlight = null;

/**
 * 音声 VC・位置 DC・ビデオ VC の mediasoup を初期化する
 */
export async function initTenantMediasoupWorkers() {
    if (voiceWorkerBundles.length > 0) return;
    if (workerInitInFlight) {
        await workerInitInFlight;
        return;
    }
    workerInitInFlight = (async () => {
        getPortLayout();
        await createVoicePlaneWorkers();
        await createVideoVcWorkers();
    })();
    try {
        await workerInitInFlight;
    } catch (err) {
        workerInitInFlight = null;
        throw err;
    }
}

/** @deprecated use getNextVoiceWorkerBundle */
export function getNextWorker() {
    return getNextVoiceWorkerBundle().worker;
}

/** @deprecated */
export function getNextVideoVcWorker() {
    return getNextVideoWorkerBundle().worker;
}

export async function getOrCreateVCRouter(roomId) {
    if (!vcRouters.has(roomId)) {
        if (vcRouters.size >= VC_MAX_MEDIASOUP_ROUTERS) {
            throw new Error('room_limit');
        }
        const bundle = getNextVoiceWorkerBundle();
        const router = await bundle.worker.createRouter({
            mediaCodecs: mediasoupConfig.router.mediaCodecs,
        });
        vcRouters.set(roomId, router);
        vcRouterBundles.set(router.id, bundle);
        console.log(`[VC] Created Router for room: ${roomId}`);
    }
    return vcRouters.get(roomId);
}

export async function getOrCreateVideoVCRouter(roomId) {
    if (!videoVcRouters.has(roomId)) {
        if (videoVcRouters.size >= VC_MAX_MEDIASOUP_ROUTERS) {
            throw new Error('room_limit');
        }
        const bundle = getNextVideoWorkerBundle();
        const router = await bundle.worker.createRouter({
            mediaCodecs: videoVcMediasoupConfig.router.mediaCodecs,
        });
        videoVcRouters.set(roomId, router);
        videoRouterBundles.set(router.id, bundle);
        console.log(`[Video VC] Created Router for room: ${roomId}`);
    }
    return videoVcRouters.get(roomId);
}

/**
 * 運用・報告用の WebRtcServer ポート概要
 */
export function getMediasoupWebRtcServerLayout() {
    const layout = getPortLayout();
    return {
        voiceWorkers: voiceWorkerBundles.map((b) => ({
            voicePort: b.voicePort,
            positionPort: b.positionPort,
        })),
        videoWorkers: videoWorkerBundles.map((b) => ({ videoPort: b.videoPort })),
        resolved: resolveMediasoupWebRtcPorts(),
        portLayout: layout,
    };
}