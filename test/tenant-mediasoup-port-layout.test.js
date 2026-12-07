// test/tenant-mediasoup-port-layout.test.js
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    planMediasoupPortLayout,
    validateMediasoupPortLayout,
} from '../lib/tenant-mediasoup-port-layout.js';

const prodEnv = {
    VC_RTC_MIN_PORT: '45000',
    VC_RTC_MAX_PORT: '45100',
    VIDEO_VC_RTC_MIN_PORT: '46000',
    VIDEO_VC_RTC_MAX_PORT: '46100',
};

const stagingEnv = {
    VC_RTC_MIN_PORT: '45200',
    VC_RTC_MAX_PORT: '45299',
    VIDEO_VC_RTC_MIN_PORT: '46200',
    VIDEO_VC_RTC_MAX_PORT: '46299',
};

describe('planMediasoupPortLayout', () => {
    it('prod single worker: WebRtc at 45000/45001/46000, worker RTC starts at 45002', () => {
        const layout = planMediasoupPortLayout(prodEnv, 1, 1);
        assert.equal(layout.voicePlanes[0].voicePort, 45000);
        assert.equal(layout.voicePlanes[0].positionPort, 45001);
        assert.equal(layout.voicePlanes[0].rtcMinPort, 45002);
        assert.equal(layout.videoPlanes[0].videoPort, 46000);
        assert.equal(layout.videoPlanes[0].rtcMinPort, 46001);
        assert.equal(layout.voicePlanes[0].rtcMinPort > 45001, true);
        assert.equal(layout.videoPlanes[0].rtcMinPort > 46000, true);
    });

    it('staging single worker: WebRtc 45200/45201/46200', () => {
        const layout = planMediasoupPortLayout(stagingEnv, 1, 1);
        assert.equal(layout.voicePlanes[0].voicePort, 45200);
        assert.equal(layout.voicePlanes[0].positionPort, 45201);
        assert.equal(layout.voicePlanes[0].rtcMinPort, 45202);
        assert.equal(layout.videoPlanes[0].videoPort, 46200);
        assert.equal(layout.videoPlanes[0].rtcMinPort, 46201);
    });

    it('two voice workers: no overlap between voice/p position ports across workers', () => {
        const layout = planMediasoupPortLayout(prodEnv, 2, 1);
        assert.equal(layout.voicePlanes[0].voicePort, 45000);
        assert.equal(layout.voicePlanes[0].positionPort, 45001);
        assert.equal(layout.voicePlanes[1].voicePort, 45002);
        assert.equal(layout.voicePlanes[1].positionPort, 45003);
        const ports = layout.allWebRtcServerPorts;
        assert.equal(new Set(ports).size, ports.length);
        assert.equal(layout.voicePlanes[0].rtcMinPort, 45004);
    });

    it('validate rejects WebRtc port inside worker RTC range', () => {
        const layout = planMediasoupPortLayout(prodEnv, 1, 1);
        const bad = structuredClone(layout);
        bad.voicePlanes[0].rtcMinPort = 45000;
        assert.throws(
            () => validateMediasoupPortLayout(bad),
            /falls inside worker RTC range/,
        );
    });

    it('validate rejects duplicate WebRtcServer ports', () => {
        const layout = planMediasoupPortLayout(prodEnv, 1, 1);
        const bad = structuredClone(layout);
        bad.allWebRtcServerPorts.push(bad.allWebRtcServerPorts[0]);
        assert.throws(() => validateMediasoupPortLayout(bad), /duplicate port/);
    });
});