// e2e/tenant-position-presence.spec.js — 位置 DC・presence・VC 非依存
import { test, expect } from '@playwright/test';
import {
    installTenantE2EHarness,
    enterWorld,
    dismissBlockingModals,
    waitForSocketConnected,
} from './helpers/tenant-metaverse-agent.mjs';

const TENANT_ID = 'P-01';

async function waitPositionDcReady(page, timeoutMs = 90_000) {
    await expect
        .poll(
            async () => {
                const d = await page.evaluate(() => window.__tenantE2E?.getPositionTransportDiagnostics?.());
                return d?.dcReady === true ? d : null;
            },
            { timeout: timeoutMs },
        )
        .not.toBeNull();
}

test.describe('position datachannel and presence', () => {
    test('two guests sync position via datachannel', async ({ browser }) => {
        test.setTimeout(300_000);
        const ctxA = await browser.newContext();
        const ctxB = await browser.newContext();
        const pageA = await ctxA.newPage();
        const pageB = await ctxB.newPage();
        await installTenantE2EHarness(pageA);
        await installTenantE2EHarness(pageB);

        await enterWorld(pageA, {
            tenantId: TENANT_ID,
            username: `pos-a-${Date.now()}`,
            unlockPhysics: false,
        });
        await enterWorld(pageB, {
            tenantId: TENANT_ID,
            username: `pos-b-${Date.now()}`,
            unlockPhysics: false,
        });
        await dismissBlockingModals(pageA);
        await dismissBlockingModals(pageB);
        await waitForSocketConnected(pageA);
        await waitForSocketConnected(pageB);

        await waitPositionDcReady(pageA);
        await waitPositionDcReady(pageB);

        const diagA = await pageA.evaluate(() => window.__tenantE2E.getPositionTransportDiagnostics());
        expect(diagA.dcReady).toBe(true);
        expect(diagA.stats?.sent).toBeGreaterThan(0);

        await pageA.screenshot({
            path: '/opt/cursor/artifacts/tenant-position-dc-two-clients.png',
            fullPage: false,
        });

        await ctxA.close();
        await ctxB.close();
    });

    test('socket fallback when position UDP disabled', async ({ browser }) => {
        test.setTimeout(180_000);
        const page = await browser.newPage();
        await installTenantE2EHarness(page);
        await enterWorld(page, {
            tenantId: TENANT_ID,
            username: `pos-fb-${Date.now()}`,
            unlockPhysics: false,
        });
        await dismissBlockingModals(page);
        await page.evaluate(() => window.__tenantE2E.setPositionSocketFallback(true));
        const diag = await page.evaluate(() => window.__tenantE2E.getPositionTransportDiagnostics());
        expect(diag.dcReady).toBe(false);
        expect(diag.mode).toBe('socket');
        await page.screenshot({
            path: '/opt/cursor/artifacts/tenant-position-socket-fallback.png',
        });
        await page.close();
    });

    test('reconnect does not leave duplicate remote avatars', async ({ browser }) => {
        test.setTimeout(300_000);
        const ctxA = await browser.newContext();
        const ctxB = await browser.newContext();
        const pageA = await ctxA.newPage();
        const pageB = await ctxB.newPage();
        await installTenantE2EHarness(pageA);
        await installTenantE2EHarness(pageB);

        await enterWorld(pageA, {
            tenantId: TENANT_ID,
            username: `rc-a-${Date.now()}`,
            unlockPhysics: false,
        });
        await enterWorld(pageB, {
            tenantId: TENANT_ID,
            username: `rc-b-${Date.now()}`,
            unlockPhysics: false,
        });
        await waitForSocketConnected(pageA);
        await waitForSocketConnected(pageB);
        await waitPositionDcReady(pageA);
        await waitPositionDcReady(pageB);

        const countRemotes = (page) =>
            page.evaluate(() => {
                const app = window.__tenantMetaverseApp;
                return app?.playerManager?.remotePlayers?.size ?? -1;
            });

        await expect.poll(async () => countRemotes(pageA), { timeout: 30_000 }).toBe(1);
        await ctxB.close();
        await pageA.waitForTimeout(4000);
        await expect.poll(async () => countRemotes(pageA), { timeout: 30_000 }).toBe(0);

        const ctxB2 = await browser.newContext();
        const pageB2 = await ctxB2.newPage();
        await installTenantE2EHarness(pageB2);
        await enterWorld(pageB2, {
            tenantId: TENANT_ID,
            username: `rc-b2-${Date.now()}`,
            unlockPhysics: false,
        });
        await waitForSocketConnected(pageB2);
        await waitPositionDcReady(pageB2);
        await pageA.waitForTimeout(3000);
        await expect.poll(async () => countRemotes(pageA), { timeout: 30_000 }).toBe(1);

        await ctxA.close();
        await ctxB2.close();
    });

    test('position DC stays up when speaker and mic off (VC not joined)', async ({ page }) => {
        test.setTimeout(180_000);
        await installTenantE2EHarness(page);
        await enterWorld(page, {
            tenantId: TENANT_ID,
            username: `pos-vc-off-${Date.now()}`,
            unlockPhysics: false,
        });
        await dismissBlockingModals(page);
        await waitPositionDcReady(page);

        const vcm = await page.evaluate(() => window.__tenantE2E.getVoiceChatManager());
        expect(vcm?.isJoined).not.toBe(true);

        const diag = await page.evaluate(() => window.__tenantE2E.getPositionTransportDiagnostics());
        expect(diag.dcReady).toBe(true);

        await page.locator('#speaker-btn').click();
        await page.locator('#mic-btn').click();

        await expect
            .poll(async () => {
                const d = await page.evaluate(() =>
                    window.__tenantE2E.getPositionTransportDiagnostics(),
                );
                return d?.dcReady === true;
            })
            .toBe(true);

        await page.screenshot({
            path: '/opt/cursor/artifacts/tenant-position-dc-vc-off.png',
        });
    });
});