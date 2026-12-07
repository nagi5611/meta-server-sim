// e2e/tenant-vc-local.spec.js — ローカル WebRtcServer で音声・映像 transport 確立
import { test, expect } from '@playwright/test';
import {
    installTenantE2EHarness,
    enterWorld,
    dismissBlockingModals,
} from './helpers/tenant-metaverse-agent.mjs';

const TENANT_ID = 'P-01';

async function joinVoiceAndUnmute(page) {
    await page.locator('#speaker-btn').click();
    await page.locator('#mic-btn').click();
}

async function getVcDuplexState(page) {
    return page.evaluate(async () => {
        const vcm = window.__tenantE2E?.getVoiceChatManager?.();
        if (!vcm) return { error: 'no voice manager' };
        const waitMs = 60_000;
        const start = Date.now();
        while (Date.now() - start < waitMs) {
            const joined = Boolean(vcm.isJoined);
            const producers = vcm.producers?.size ?? (vcm.audioProducer ? 1 : 0);
            const consumers = vcm.consumers?.size ?? 0;
            if (joined && producers > 0 && consumers > 0) {
                return { joined, producers, consumers };
            }
            await new Promise((r) => setTimeout(r, 500));
        }
        return {
            joined: Boolean(vcm.isJoined),
            producers: vcm.producers?.size ?? 0,
            consumers: vcm.consumers?.size ?? 0,
            error: 'timeout',
        };
    });
}

test.describe('local VC with WebRtcServer', () => {
    test('two clients audio VC consumers connect', async ({ browser }) => {
        test.setTimeout(300_000);
        const ctxA = await browser.newContext();
        const ctxB = await browser.newContext();
        const pageA = await ctxA.newPage();
        const pageB = await ctxB.newPage();
        await installTenantE2EHarness(pageA);
        await installTenantE2EHarness(pageB);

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

        await joinVoiceAndUnmute(pageA);
        await joinVoiceAndUnmute(pageB);

        const stateA = await getVcDuplexState(pageA);
        const stateB = await getVcDuplexState(pageB);
        expect(stateA.error, JSON.stringify(stateA)).toBeFalsy();
        expect(stateB.error, JSON.stringify(stateB)).toBeFalsy();
        expect(stateA.consumers).toBeGreaterThan(0);
        expect(stateB.consumers).toBeGreaterThan(0);

        await pageA.screenshot({ path: '/opt/cursor/artifacts/tenant-local-vc-audio.png' });

        await ctxA.close();
        await ctxB.close();
    });
});