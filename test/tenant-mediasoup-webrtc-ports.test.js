// test/tenant-mediasoup-webrtc-ports.test.js
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { deriveMediasoupWebRtcPortsFromEnv } from '../lib/tenant-mediasoup-core.js';

describe('deriveMediasoupWebRtcPortsFromEnv', () => {
    it('derives prod-like ports from VC_RTC_MIN without new keys', () => {
        const p = deriveMediasoupWebRtcPortsFromEnv({
            VC_RTC_MIN_PORT: '45000',
            VC_RTC_MAX_PORT: '45100',
            VIDEO_VC_RTC_MIN_PORT: '46000',
            VIDEO_VC_RTC_MAX_PORT: '46100',
        });
        assert.equal(p.vc, 45000);
        assert.equal(p.position, 45001);
        assert.equal(p.video, 46000);
    });

    it('derives staging-like ports', () => {
        const p = deriveMediasoupWebRtcPortsFromEnv({
            VC_RTC_MIN_PORT: '45200',
            VIDEO_VC_RTC_MIN_PORT: '46200',
        });
        assert.equal(p.vc, 45200);
        assert.equal(p.position, 45201);
        assert.equal(p.video, 46200);
    });

    it('explicit VC_WEBRTC_PORT overrides min', () => {
        const p = deriveMediasoupWebRtcPortsFromEnv({
            VC_RTC_MIN_PORT: '45000',
            VC_WEBRTC_PORT: '45010',
        });
        assert.equal(p.vc, 45010);
        assert.equal(p.position, 45001);
    });
});