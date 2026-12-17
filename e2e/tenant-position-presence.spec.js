// e2e/tenant-position-presence.spec.js — 位置 DC・presence・VC 非依存
import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import {
    enterWorld,
    dismissBlockingModals,
    leaveWorldGracefully,
} from './helpers/tenant-metaverse-agent.mjs';

const TENANT_ID = 'P-01';
const ARTIFACTS = process.env.MCP_ARTIFACTS_DIR || '/opt/cursor/artifacts';

/**
 * @param {string} filename
 * @param {unknown} data
 */
function writeEvidence(filename, data) {
    fs.mkdirSync(ARTIFACTS, { recursive: true });
    const out = path.join(ARTIFACTS, filename);
    fs.writeFileSync(out, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
    return out;
}

async function countRemoteAvatars(page) {
    return page.evaluate(() => {
        const app = window.__tenantE2E?.getMetaverseApp?.();
        return app?.playerManager?.remotePlayers?.size ?? -1;
    });
}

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

        await waitPositionDcReady(pageA);
        await waitPositionDcReady(pageB);

        const diagA = await pageA.evaluate(() => window.__tenantE2E.getPositionTransportDiagnostics());
        const diagB = await pageB.evaluate(() => window.__tenantE2E.getPositionTransportDiagnostics());
        await expect
            .poll(async () => {
                const d = await pageA.evaluate(() =>
                    window.__tenantE2E.getPositionTransportDiagnostics(),
                );
                return (d?.stats?.sent ?? 0) > 0;
            }, { timeout: 60_000 })
            .toBe(true);

        const evidencePath = writeEvidence('staging-1a-position-dc-evidence.json', {
            at: new Date().toISOString(),
            diagA,
            diagB,
            sentA: (await pageA.evaluate(() =>
                window.__tenantE2E.getPositionTransportDiagnostics(),
            )).stats,
        });
        expect(diagA.dcReady).toBe(true);
        expect(diagA.stats?.sent).toBeGreaterThan(0);

        const shotPath = path.join(ARTIFACTS, 'staging-1a-position-dc-two-clients.png');
        await pageA.screenshot({ path: shotPath, fullPage: false });

        await ctxA.close();
        await ctxB.close();
    });

    test('socket fallback when position UDP disabled', async ({ browser }) => {
        test.setTimeout(180_000);
        const page = await browser.newPage();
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
        test.setTimeout(600_000);
        const ctxA = await browser.newContext();
        const ctxB = await browser.newContext();
        const pageA = await ctxA.newPage();
        const pageB = await ctxB.newPage();

        await Promise.all([
            enterWorld(pageA, {
                tenantId: TENANT_ID,
                username: `rc-a-${Date.now()}`,
                unlockPhysics: false,
            }),
            enterWorld(pageB, {
                tenantId: TENANT_ID,
                username: `rc-b-${Date.now()}`,
                unlockPhysics: false,
            }),
        ]);
        await waitPositionDcReady(pageA);
        await waitPositionDcReady(pageB);

        const remBefore = await countRemoteAvatars(pageA);
        await expect.poll(async () => countRemoteAvatars(pageA), { timeout: 30_000 }).toBe(1);
        await leaveWorldGracefully(pageB);
        await ctxB.close();
        await pageA.waitForTimeout(2000);
        await expect.poll(async () => countRemoteAvatars(pageA), { timeout: 30_000 }).toBe(0);

        const ctxB2 = await browser.newContext();
        const pageB2 = await ctxB2.newPage();
        await enterWorld(pageB2, {
            tenantId: TENANT_ID,
            username: `rc-b2-${Date.now()}`,
            unlockPhysics: false,
        });
        await waitPositionDcReady(pageB2);
        await pageA.waitForTimeout(3000);
        await expect.poll(async () => countRemoteAvatars(pageA), { timeout: 30_000 }).toBe(1);
        const remAfterRejoin = await countRemoteAvatars(pageA);

        const evidencePath = writeEvidence('staging-1b-reconnect-avatars-evidence.json', {
            at: new Date().toISOString(),
            remBefore,
            remAfterLeave: 0,
            remAfterRejoin,
        });
        expect(evidencePath).toBeTruthy();

        await ctxA.close();
        await ctxB2.close();
    });

    test('position DC stays up when speaker and mic off (VC not joined)', async ({ page }) => {
        test.setTimeout(180_000);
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