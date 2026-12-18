// e2e/production-presence-overlay.spec.js — 本番在室オーバーレイ（左上 HUD）スモーク
import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { enterWorld, dismissBlockingModals } from './helpers/tenant-metaverse-agent.mjs';

const TENANT_ID = process.env.E2E_TENANT_ID || 'P-01';
const ARTIFACTS = process.env.MCP_ARTIFACTS_DIR || '/opt/cursor/artifacts/pr127-verify';
const READY_MS = Number(process.env.E2E_PRESENCE_OVERLAY_READY_MS || 300_000);
const BASE = (process.env.E2E_BASE_URL || process.env.SIM_ORIGIN || 'https://sim.mmh-virtual.jp').replace(
    /\/$/,
    '',
);

const SELECTORS = {
    root: '#tenant-room-presence-overlay',
    toggle: '#tenant-room-presence-toggle',
    connection: '[data-testid="tenant-room-presence-connection"]',
    ping: '[data-testid="tenant-room-presence-ping"]',
    positionTransport: '[data-testid="tenant-room-presence-position-transport"]',
    users: '[data-testid="tenant-room-presence-users"]',
    count: '[data-testid="tenant-room-presence-count"]',
};

function writeSummary(payload) {
    fs.mkdirSync(ARTIFACTS, { recursive: true });
    fs.writeFileSync(path.join(ARTIFACTS, 'summary.json'), `${JSON.stringify(payload, null, 2)}\n`);
}

test.describe('production room presence overlay (PR127)', () => {
    test.use({ baseURL: BASE });

    test('overlay HUD after enterWorld harness', async ({ page }) => {
        test.setTimeout(READY_MS * 2);
        let username = '';
        let snapshot = null;

        try {
            username = `pr127-${Date.now()}`;
            await enterWorld(page, {
                tenantId: TENANT_ID,
                username,
                unlockPhysics: false,
                waitSocket: true,
            });
            await dismissBlockingModals(page);

            await expect(page.locator(SELECTORS.root)).toBeVisible({ timeout: READY_MS });
            await expect(page.locator(SELECTORS.connection)).toBeVisible();

            await expect
                .poll(
                    async () => {
                        const snap = await page.evaluate(() =>
                            window.__tenantE2E?.getRoomPresenceOverlaySnapshot?.(),
                        );
                        return snap?.connection === '接続済み';
                    },
                    { timeout: READY_MS },
                )
                .toBe(true);

            await expect
                .poll(
                    async () => {
                        const snap = await page.evaluate(() =>
                            window.__tenantE2E?.getRoomPresenceOverlaySnapshot?.(),
                        );
                        return /ms/.test(snap?.ping || '');
                    },
                    { timeout: READY_MS },
                )
                .toBe(true);

            snapshot = await page.evaluate(() =>
                window.__tenantE2E?.getRoomPresenceOverlaySnapshot?.(),
            );

            expect(snapshot).toBeTruthy();
            expect(snapshot.positionTransport).toMatch(/WebSocket|UDP|DataChannel/i);
            expect((snapshot.userLabels?.length ?? 0) >= 1).toBe(true);
            expect(snapshot.userLabels.join('|')).toContain(username);

            const desktopShot = path.join(ARTIFACTS, 'production-presence-overlay-desktop.png');
            await page.screenshot({ path: desktopShot, fullPage: false });

            writeSummary({
                ok: true,
                tenantId: TENANT_ID,
                baseUrl: BASE,
                username,
                selectors: SELECTORS,
                snapshot,
                screenshots: [desktopShot],
                verifiedAt: new Date().toISOString(),
            });
        } catch (err) {
            const failShot = path.join(ARTIFACTS, 'production-presence-overlay-failure.png');
            await page.screenshot({ path: failShot, fullPage: true }).catch(() => undefined);
            writeSummary({
                ok: false,
                tenantId: TENANT_ID,
                baseUrl: BASE,
                username,
                selectors: SELECTORS,
                snapshot,
                error: err instanceof Error ? err.message : String(err),
                screenshots: [failShot],
                verifiedAt: new Date().toISOString(),
            });
            throw err;
        }
    });
});