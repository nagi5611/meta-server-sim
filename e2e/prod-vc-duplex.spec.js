// e2e/prod-vc-duplex.spec.js — 本番: 2 クライアント音声・ビデオ VC 双方向（WebRTC シグナリング + consumer）
import fs from 'node:fs/promises';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import {
    enterWorld,
    dismissBlockingModals,
    enableVoiceSpeaker,
    enableVoiceMic,
    waitForVoiceRoomJoined,
    waitForVoiceRecvTransport,
    waitForVoiceSendTransport,
    waitForVoiceVcDuplexState,
    waitForVideoRoomJoined,
    enableVideoRecv,
    startVideoCameraE2E,
    waitForVideoSendTransport,
    waitForVideoVcDuplexState,
} from './helpers/tenant-metaverse-agent.mjs';

const TENANT_ID = process.env.E2E_TENANT_ID || 'P-01';
const BASE_URL = (process.env.E2E_BASE_URL || 'https://sim.mmh-virtual.jp').replace(/\/$/, '');
const ARTIFACTS = process.env.MCP_ARTIFACTS_DIR || '/opt/cursor/artifacts';

/**
 * @param {import('@playwright/test').Browser} browser
 */
async function newVcDuplexContext(browser) {
    const context = await browser.newContext({
        permissions: ['microphone', 'camera'],
    });
    await context.grantPermissions(['microphone', 'camera'], { origin: BASE_URL });
    return context;
}

/**
 * @param {string} filename
 * @param {unknown} data
 */
async function writeEvidence(filename, data) {
    await fs.mkdir(ARTIFACTS, { recursive: true });
    const out = path.join(ARTIFACTS, filename);
    await fs.writeFile(out, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
    return out;
}

test.describe('production VC duplex', () => {
    test('two clients audio VC: remote consumer appears', async ({ browser }) => {
        test.setTimeout(420_000);

        const ctxA = await newVcDuplexContext(browser);
        const ctxB = await newVcDuplexContext(browser);
        const pageA = await ctxA.newPage();
        const pageB = await ctxB.newPage();

        await enterWorld(pageA, {
            tenantId: TENANT_ID,
            username: `vc-a-${Date.now()}`,
            unlockPhysics: false,
        });
        await enterWorld(pageB, {
            tenantId: TENANT_ID,
            username: `vc-b-${Date.now()}`,
            unlockPhysics: false,
        });
        await dismissBlockingModals(pageA);
        await dismissBlockingModals(pageB);

        await waitForVoiceRoomJoined(pageA);
        await waitForVoiceRoomJoined(pageB);
        await enableVoiceSpeaker(pageA);
        await enableVoiceSpeaker(pageB);
        await waitForVoiceRecvTransport(pageA);
        await waitForVoiceRecvTransport(pageB);
        await enableVoiceMic(pageA);
        await enableVoiceMic(pageB);
        await waitForVoiceSendTransport(pageA);
        await waitForVoiceSendTransport(pageB);

        const stateA = await waitForVoiceVcDuplexState(pageA);
        const stateB = await waitForVoiceVcDuplexState(pageB);

        const evidencePath = await writeEvidence('prod-vc-audio-duplex-evidence.json', {
            tenantId: TENANT_ID,
            clientA: stateA,
            clientB: stateB,
            at: new Date().toISOString(),
        });

        expect(stateA.error, JSON.stringify({ stateA, evidencePath })).toBeFalsy();
        expect(stateB.error, JSON.stringify({ stateB, evidencePath })).toBeFalsy();
        expect(stateA.send, JSON.stringify(stateA)).toBeTruthy();
        expect(stateA.recv, JSON.stringify(stateA)).toBeTruthy();
        expect(stateB.send, JSON.stringify(stateB)).toBeTruthy();
        expect(stateB.recv, JSON.stringify(stateB)).toBeTruthy();
        expect(stateA.producers, `A: ${JSON.stringify(stateA)}`).toBeGreaterThan(0);
        expect(stateA.consumers, `A: ${JSON.stringify(stateA)}`).toBeGreaterThan(0);
        expect(stateB.producers, `B: ${JSON.stringify(stateB)}`).toBeGreaterThan(0);
        expect(stateB.consumers, `B: ${JSON.stringify(stateB)}`).toBeGreaterThan(0);

        await ctxA.close();
        await ctxB.close();
    });

    test('two clients video VC: remote video producer visible', async ({ browser }) => {
        test.setTimeout(420_000);

        const ctxA = await newVcDuplexContext(browser);
        const ctxB = await newVcDuplexContext(browser);
        const pageA = await ctxA.newPage();
        const pageB = await ctxB.newPage();

        await enterWorld(pageA, {
            tenantId: TENANT_ID,
            username: `vv-a-${Date.now()}`,
            unlockPhysics: false,
        });
        await enterWorld(pageB, {
            tenantId: TENANT_ID,
            username: `vv-b-${Date.now()}`,
            unlockPhysics: false,
        });
        await dismissBlockingModals(pageA);
        await dismissBlockingModals(pageB);

        await waitForVideoRoomJoined(pageA);
        await waitForVideoRoomJoined(pageB);
        await startVideoCameraE2E(pageA);
        await startVideoCameraE2E(pageB);
        await waitForVideoSendTransport(pageA);
        await waitForVideoSendTransport(pageB);
        await enableVideoRecv(pageA);
        await enableVideoRecv(pageB);

        const stateA = await waitForVideoVcDuplexState(pageA);
        const stateB = await waitForVideoVcDuplexState(pageB);

<<<<<<< HEAD
        const evidencePath = await writeEvidence('prod-vc-video-duplex-evidence.json', {
=======
        const evidencePath = await writeEvidence('staging-1c-vc-video-duplex-evidence.json', {
>>>>>>> f2bcf3f (test(e2e): staging 1a-1c harness with PR #125 VC helpers)
            tenantId: TENANT_ID,
            clientA: stateA,
            clientB: stateB,
            at: new Date().toISOString(),
        });

        expect(stateA.error, JSON.stringify({ stateA, evidencePath })).toBeFalsy();
        expect(stateB.error, JSON.stringify({ stateB, evidencePath })).toBeFalsy();
        expect(stateA.send, JSON.stringify(stateA)).toBeTruthy();
        expect(stateA.recv, JSON.stringify(stateA)).toBeTruthy();
        expect(stateB.send, JSON.stringify(stateB)).toBeTruthy();
        expect(stateB.recv, JSON.stringify(stateB)).toBeTruthy();
        expect(stateA.producers, `A: ${JSON.stringify(stateA)}`).toBeGreaterThan(0);
        expect(stateA.videoConsumers, `A: ${JSON.stringify(stateA)}`).toBeGreaterThan(0);
        expect(stateB.producers, `B: ${JSON.stringify(stateB)}`).toBeGreaterThan(0);
        expect(stateB.videoConsumers, `B: ${JSON.stringify(stateB)}`).toBeGreaterThan(0);

        await ctxA.close();
        await ctxB.close();
    });
});