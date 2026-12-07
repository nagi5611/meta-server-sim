// e2e/prod-vc-duplex.spec.js — 本番: 2 クライアント音声・ビデオ VC 双方向（WebRTC シグナリング + consumer）
import fs from 'node:fs/promises';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import {
    enterWorld,
    dismissBlockingModals,
    clickTenantMenuButton,
    joinVoiceAndUnmute,
    waitForVoiceRoomJoined,
    waitForVoiceVcDuplexState,
    waitForVideoVcDuplexState,
} from './helpers/tenant-metaverse-agent.mjs';

const TENANT_ID = process.env.E2E_TENANT_ID || 'P-01';
const ARTIFACTS = process.env.MCP_ARTIFACTS_DIR || '/opt/cursor/artifacts';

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

        const ctxA = await browser.newContext();
        const ctxB = await browser.newContext();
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
        await joinVoiceAndUnmute(pageA);
        await joinVoiceAndUnmute(pageB);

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

        const ctxA = await browser.newContext();
        const ctxB = await browser.newContext();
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

        await clickTenantMenuButton(pageA, 'video-btn');
        await clickTenantMenuButton(pageB, 'video-btn');
        await expect(pageA.locator('#video-modal')).toHaveClass(/visible/, { timeout: 30_000 });
        await expect(pageB.locator('#video-modal')).toHaveClass(/visible/, { timeout: 30_000 });

        const startA = pageA.locator('#video-start-btn');
        const startB = pageB.locator('#video-start-btn');
        if (await startA.isVisible({ timeout: 5_000 }).catch(() => false)) {
            await startA.evaluate((el) => el.click());
        }
        if (await startB.isVisible({ timeout: 5_000 }).catch(() => false)) {
            await startB.evaluate((el) => el.click());
        }

        const stateA = await waitForVideoVcDuplexState(pageA);
        const stateB = await waitForVideoVcDuplexState(pageB);

        const evidencePath = await writeEvidence('prod-vc-video-duplex-evidence.json', {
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
        expect(
            stateA.producers + (stateA.videoConsumers || 0),
            `A: ${JSON.stringify(stateA)}`,
        ).toBeGreaterThan(0);
        expect(
            stateB.consumers + (stateB.videoConsumers || 0),
            `B: ${JSON.stringify(stateB)}`,
        ).toBeGreaterThan(0);

        await ctxA.close();
        await ctxB.close();
    });
});