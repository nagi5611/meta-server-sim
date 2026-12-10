// e2e/tenant-room-presence-overlay-mobile.spec.js — モバイルのみ（staging 検証用）
import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { enterWorld, dismissBlockingModals } from './helpers/tenant-metaverse-agent.mjs';
import { waitForSocketConnected } from './helpers/tenant-metaverse.mjs';

const TENANT_ID = process.env.E2E_TENANT_ID || 'P-01';
const ARTIFACTS = process.env.MCP_ARTIFACTS_DIR || '/opt/cursor/artifacts';
const READY_MS = Number(process.env.E2E_PRESENCE_OVERLAY_READY_MS || 300_000);

test('mobile overlay screenshot', async ({ browser }) => {
    test.setTimeout(READY_MS * 2);
    fs.mkdirSync(ARTIFACTS, { recursive: true });
    const ctx = await browser.newContext({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
    });
    const page = await ctx.newPage();
    await enterWorld(page, {
        tenantId: TENANT_ID,
        username: `ov-m-${Date.now()}`,
        unlockPhysics: false,
        waitSocket: false,
    });
    await dismissBlockingModals(page);
    await expect(page.locator('#tenant-room-presence-overlay')).toBeVisible({ timeout: READY_MS });
    await waitForSocketConnected(page);
    await expect
        .poll(
            async () => {
                const snap = await page.evaluate(() =>
                    window.__tenantE2E?.getRoomPresenceOverlaySnapshot?.(),
                );
                return snap?.connection === '接続済み' && /ms/.test(snap?.ping || '');
            },
            { timeout: READY_MS },
        )
        .toBe(true);
    const shot = path.join(ARTIFACTS, 'tenant-room-presence-overlay-mobile-390x844.png');
    await page.screenshot({ path: shot });
    await ctx.close();
});