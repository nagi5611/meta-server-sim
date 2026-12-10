// e2e/tenant-room-presence-overlay.spec.js — 在室オーバーレイ（2クライアント）
import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { enterWorld, dismissBlockingModals } from './helpers/tenant-metaverse-agent.mjs';
import { waitForSocketConnected } from './helpers/tenant-metaverse.mjs';

const TENANT_ID = process.env.E2E_TENANT_ID || 'P-01';
const ARTIFACTS = process.env.MCP_ARTIFACTS_DIR || '/opt/cursor/artifacts';
const READY_MS = Number(process.env.E2E_PRESENCE_OVERLAY_READY_MS || 300_000);

/**
 * @param {import('@playwright/test').Page} page
 */
async function waitForOverlayReady(page) {
    await expect(page.locator('#tenant-room-presence-overlay')).toBeVisible({ timeout: READY_MS });
    await waitForSocketConnected(page);
    await expect
        .poll(
            async () => {
                const snap = await page.evaluate(() =>
                    window.__tenantE2E?.getRoomPresenceOverlaySnapshot?.(),
                );
                if (snap?.connection !== '接続済み') return false;
                return /WebSocket \(TCP\)/.test(snap.positionTransport || '');
            },
            { timeout: READY_MS },
        )
        .toBe(true);
    await expect
        .poll(
            async () => {
                const ping =
                    (await page.evaluate(() =>
                        window.__tenantE2E?.getRoomPresenceOverlaySnapshot?.(),
                    ))?.ping || '';
                return /ms/.test(ping);
            },
            { timeout: READY_MS },
        )
        .toBe(true);
}

test.describe('tenant room presence overlay', () => {
    test('two clients show names, ping, and WebSocket transport', async ({ browser }) => {
        test.setTimeout(READY_MS * 3);
        fs.mkdirSync(ARTIFACTS, { recursive: true });

        const nameA = `ov-a-${Date.now()}`;
        const nameB = `ov-b-${Date.now()}`;

        const ctxA = await browser.newContext({
            viewport: { width: 1440, height: 900 },
        });
        const ctxB = await browser.newContext({
            viewport: { width: 1440, height: 900 },
        });
        const pageA = await ctxA.newPage();
        const pageB = await ctxB.newPage();

        await enterWorld(pageA, {
            tenantId: TENANT_ID,
            username: nameA,
            unlockPhysics: false,
            waitSocket: false,
        });
        await dismissBlockingModals(pageA);
        await enterWorld(pageB, {
            tenantId: TENANT_ID,
            username: nameB,
            unlockPhysics: false,
            waitSocket: false,
        });
        await dismissBlockingModals(pageB);

        await waitForOverlayReady(pageA);
        await waitForOverlayReady(pageB);

        await expect
            .poll(
                async () => {
                    const counts = await Promise.all([
                        pageA.evaluate(
                            () => window.__tenantE2E?.getRemotePlayerCount?.() ?? -1,
                        ),
                        pageB.evaluate(
                            () => window.__tenantE2E?.getRemotePlayerCount?.() ?? -1,
                        ),
                    ]);
                    return counts.every((n) => n >= 1);
                },
                { timeout: READY_MS },
            )
            .toBe(true);

        await expect
            .poll(
                async () => {
                    const snapA = await pageA.evaluate(() =>
                        window.__tenantE2E.getRoomPresenceOverlaySnapshot(),
                    );
                    const snapB = await pageB.evaluate(() =>
                        window.__tenantE2E.getRoomPresenceOverlaySnapshot(),
                    );
                    const usersA = snapA?.userLabels?.join('|') || '';
                    const usersB = snapB?.userLabels?.join('|') || '';
                    return usersA.includes(nameA) && usersB.includes(nameB) && usersA.includes(nameB);
                },
                { timeout: READY_MS },
            )
            .toBe(true);

        const finalA = await pageA.evaluate(() =>
            window.__tenantE2E.getRoomPresenceOverlaySnapshot(),
        );
        const finalB = await pageB.evaluate(() =>
            window.__tenantE2E.getRoomPresenceOverlaySnapshot(),
        );

        expect(finalA.positionTransport).toMatch(/WebSocket \(TCP\)/);
        expect(finalB.positionTransport).toMatch(/WebSocket \(TCP\)/);
        expect(finalA.ping).toMatch(/ms/);
        expect(finalB.ping).toMatch(/ms/);

        const desktopShot = path.join(ARTIFACTS, 'tenant-room-presence-overlay-desktop-1440x900.png');
        await pageA.screenshot({ path: desktopShot });

        await pageA.evaluate(() => {
            try {
                localStorage.setItem('tenant-room-presence-overlay-collapsed', '0');
            } catch {
                /* ignore */
            }
            document
                .getElementById('tenant-room-presence-overlay')
                ?.classList.remove('tenant-room-presence-overlay--collapsed');
        });
        await pageA.setViewportSize({ width: 390, height: 844 });
        await dismissBlockingModals(pageA);
        await expect
            .poll(
                async () => {
                    const snap = await pageA.evaluate(() =>
                        window.__tenantE2E?.getRoomPresenceOverlaySnapshot?.(),
                    );
                    const users = snap?.userLabels?.length ?? 0;
                    return users >= 2 && /ms/.test(snap?.ping || '');
                },
                { timeout: READY_MS },
            )
            .toBe(true);
        const mobileShot = path.join(ARTIFACTS, 'tenant-room-presence-overlay-mobile-390x844.png');
        await pageA.screenshot({ path: mobileShot });

        fs.writeFileSync(
            path.join(ARTIFACTS, 'tenant-room-presence-overlay-evidence.json'),
            `${JSON.stringify({ finalA, finalB, desktopShot, mobileShot }, null, 2)}\n`,
        );

        await ctxA.close();
        await ctxB.close();
    });
});