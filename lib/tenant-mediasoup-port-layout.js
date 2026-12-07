// lib/tenant-mediasoup-port-layout.js — WebRtcServer 固定ポートと worker 内部 RTC レンジの分離

/**
 * @param {Record<string, string | undefined>} envMap
 */
export function deriveMediasoupWebRtcPortsFromEnv(envMap = {}) {
    const get = (key) => {
        const raw = envMap[key];
        if (raw != null && String(raw).trim() !== '') return String(raw).trim();
        return undefined;
    };
    const read = (key, fallback) => {
        const raw = get(key);
        if (raw !== undefined) {
            const n = parseInt(raw, 10);
            if (Number.isFinite(n) && n > 0 && n <= 65535) return n;
        }
        return fallback;
    };
    const vcRtcMin = read('VC_RTC_MIN_PORT', 10000);
    const videoRtcMin = read('VIDEO_VC_RTC_MIN_PORT', 30000);
    return {
        vc: read('VC_WEBRTC_PORT', vcRtcMin),
        position: read('POSITION_WEBRTC_PORT', vcRtcMin + 1),
        video: read('VIDEO_VC_WEBRTC_PORT', videoRtcMin),
        vcRtcMin,
        videoVcRtcMin: videoRtcMin,
    };
}

/**
 * @param {number} port
 * @param {number} min
 * @param {number} max
 */
function inRange(port, min, max) {
    return port >= min && port <= max;
}

/**
 * @param {Record<string, string | undefined>} envMap
 * @param {number} voiceWorkers
 * @param {number} videoWorkers
 */
export function planMediasoupPortLayout(
    envMap = {},
    voiceWorkers = 1,
    videoWorkers = 1,
) {
    const vw = Math.max(1, Math.min(4, voiceWorkers));
    const vidw = Math.max(1, Math.min(4, videoWorkers));

    const vcRtcMin = parseInt(envMap.VC_RTC_MIN_PORT || '10000', 10);
    const vcRtcMax = parseInt(envMap.VC_RTC_MAX_PORT || String(vcRtcMin + 100), 10);
    const videoRtcMin = parseInt(envMap.VIDEO_VC_RTC_MIN_PORT || '30000', 10);
    const videoRtcMax = parseInt(
        envMap.VIDEO_VC_RTC_MAX_PORT || String(videoRtcMin + 100),
        10,
    );

    const derived = deriveMediasoupWebRtcPortsFromEnv(envMap);
    const baseVoice = derived.vc;
    const basePosition = derived.position;
    const baseVideo = derived.video;

    /** @type {{ voicePort: number, positionPort: number, rtcMinPort: number, rtcMaxPort: number }[]} */
    const voicePlanes = [];
    /** @type {number[]} */
    const allVoiceWebRtcPorts = [];

    for (let i = 0; i < vw; i++) {
        let voicePort;
        let positionPort;
        if (vw === 1) {
            voicePort = baseVoice;
            positionPort = basePosition;
        } else {
            voicePort = baseVoice + 2 * i;
            positionPort = baseVoice + 2 * i + 1;
        }
        allVoiceWebRtcPorts.push(voicePort, positionPort);
        voicePlanes.push({ voicePort, positionPort, rtcMinPort: 0, rtcMaxPort: 0 });
    }

    const voiceWebRtcHigh = Math.max(...allVoiceWebRtcPorts);
    const voicePoolStart = Math.max(vcRtcMin, voiceWebRtcHigh + 1);
    const voicePoolSize = vcRtcMax - voicePoolStart + 1;
    if (voicePoolSize < vw) {
        throw new Error(
            `[mediasoup] voice worker RTC pool too small: need ${vw} slice(s) in ${voicePoolStart}-${vcRtcMax} ` +
                `(VC_RTC range ${vcRtcMin}-${vcRtcMax}, WebRtcServer ports through ${voiceWebRtcHigh})`,
        );
    }
    const voiceSlice = Math.floor(voicePoolSize / vw);
    for (let i = 0; i < vw; i++) {
        const rtcMinPort = voicePoolStart + i * voiceSlice;
        const rtcMaxPort =
            i === vw - 1 ? vcRtcMax : voicePoolStart + (i + 1) * voiceSlice - 1;
        voicePlanes[i].rtcMinPort = rtcMinPort;
        voicePlanes[i].rtcMaxPort = rtcMaxPort;
    }

    /** @type {{ videoPort: number, rtcMinPort: number, rtcMaxPort: number }[]} */
    const videoPlanes = [];
    const allVideoWebRtcPorts = [];
    for (let i = 0; i < vidw; i++) {
        const videoPort = baseVideo + i;
        allVideoWebRtcPorts.push(videoPort);
        videoPlanes.push({ videoPort, rtcMinPort: 0, rtcMaxPort: 0 });
    }

    const videoWebRtcHigh = Math.max(...allVideoWebRtcPorts);
    const videoPoolStart = Math.max(videoRtcMin, videoWebRtcHigh + 1);
    const videoPoolSize = videoRtcMax - videoPoolStart + 1;
    if (videoPoolSize < vidw) {
        throw new Error(
            `[mediasoup] video worker RTC pool too small: need ${vidw} slice(s) in ${videoPoolStart}-${videoRtcMax} ` +
                `(VIDEO_VC_RTC range ${videoRtcMin}-${videoRtcMax}, WebRtcServer through ${videoWebRtcHigh})`,
        );
    }
    const videoSlice = Math.floor(videoPoolSize / vidw);
    for (let i = 0; i < vidw; i++) {
        const rtcMinPort = videoPoolStart + i * videoSlice;
        const rtcMaxPort =
            i === vidw - 1 ? videoRtcMax : videoPoolStart + (i + 1) * videoSlice - 1;
        videoPlanes[i].rtcMinPort = rtcMinPort;
        videoPlanes[i].rtcMaxPort = rtcMaxPort;
    }

    const layout = {
        derived,
        vcRtcMin,
        vcRtcMax,
        videoRtcMin,
        videoRtcMax,
        voiceWorkers: vw,
        videoWorkers: vidw,
        voicePlanes,
        videoPlanes,
        allWebRtcServerPorts: [...allVoiceWebRtcPorts, ...allVideoWebRtcPorts],
    };

    validateMediasoupPortLayout(layout);
    return layout;
}

/**
 * @param {ReturnType<typeof planMediasoupPortLayout>} layout
 */
export function validateMediasoupPortLayout(layout) {
    const { allWebRtcServerPorts, voicePlanes, videoPlanes, vcRtcMin, vcRtcMax, videoRtcMin, videoRtcMax } =
        layout;

    const seen = new Set();
    for (const p of allWebRtcServerPorts) {
        if (seen.has(p)) {
            throw new Error(`[mediasoup] WebRtcServer port collision: duplicate port ${p}`);
        }
        seen.add(p);
    }

    for (const [idx, plane] of voicePlanes.entries()) {
        const { voicePort, positionPort, rtcMinPort, rtcMaxPort } = plane;
        for (const p of [voicePort, positionPort]) {
            if (inRange(p, rtcMinPort, rtcMaxPort)) {
                throw new Error(
                    `[mediasoup] voice worker ${idx + 1}: WebRtcServer port ${p} falls inside worker RTC range ${rtcMinPort}-${rtcMaxPort}`,
                );
            }
            if (p < vcRtcMin || p > vcRtcMax) {
                throw new Error(
                    `[mediasoup] voice worker ${idx + 1}: WebRtcServer port ${p} outside VC_RTC range ${vcRtcMin}-${vcRtcMax}`,
                );
            }
        }
        if (rtcMinPort > rtcMaxPort) {
            throw new Error(`[mediasoup] voice worker ${idx + 1}: invalid RTC range ${rtcMinPort}-${rtcMaxPort}`);
        }
    }

    for (const [idx, plane] of videoPlanes.entries()) {
        const { videoPort, rtcMinPort, rtcMaxPort } = plane;
        if (inRange(videoPort, rtcMinPort, rtcMaxPort)) {
            throw new Error(
                `[mediasoup] video worker ${idx + 1}: WebRtcServer port ${videoPort} inside RTC range ${rtcMinPort}-${rtcMaxPort}`,
            );
        }
        if (videoPort < videoRtcMin || videoPort > videoRtcMax) {
            throw new Error(
                `[mediasoup] video worker ${idx + 1}: WebRtcServer port ${videoPort} outside VIDEO_VC_RTC range ${videoRtcMin}-${videoRtcMax}`,
            );
        }
    }

    return true;
}