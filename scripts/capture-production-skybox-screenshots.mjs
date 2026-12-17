#!/usr/bin/env node
/**
 * Production skybox screenshots (朝・昼・夕・夜) via __tenantSkybox.
 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const TENANT_BASE = (
    process.env.SKYBOX_SCREENSHOT_URL || 'https://sim.mmh-virtual.jp/P-01/'
).replace(/\/?$/, '/');
const ARTIFACT_DIR =
    process.env.SKYBOX_ARTIFACT_DIR ||
    (fs.existsSync('/opt/cursor/artifacts') ? '/opt/cursor/artifacts' : 'artifacts');
const PRESETS = ['morning', 'noon', 'evening', 'night'];

fs.mkdirSync(ARTIFACT_DIR, { recursive: true });

const adminUser = process.env.ADMIN_USERNAME || 'admin';
const adminPass = process.env.ADMIN_PASSWORD || '';

/**
 * @param {import('playwright').Page} page
 */
async function enterWorld(page) {
    const fakeAvatar = 'a2222222-2222-4222-8222-222222222222';
    const url = new URL(TENANT_BASE);
    url.searchParams.set('fromLobby', '1');
    url.searchParams.set('avatarId', fakeAvatar);
    url.searchParams.set('displayName', 'SkyboxCapture');
    await page.addInitScript(() => {
        window.__TENANT_E2E_HARNESS__ = '1';
        document.documentElement.dataset.e2eHarness = '1';
        localStorage.setItem('metaverse-control-scheme', 'keyboard');
        localStorage.setItem('username', 'SkyboxCapture');
    });
    await page.goto(url.toString(), { waitUntil: 'load', timeout: 180_000 });
    await page.waitForFunction(
        () => document.documentElement.dataset.tenantMetaverseReady === 'true',
        { timeout: 120_000 },
    );
    const kb = page.locator('#control-scheme-keyboard-btn');
    if (await kb.isVisible({ timeout: 3000 }).catch(() => false)) {
        await kb.click();
    }
    await page.waitForTimeout(2000);
}

async function main() {
    const browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({
        viewport: { width: 1280, height: 720 },
        ignoreHTTPSErrors: true,
        httpCredentials: adminPass
            ? { username: adminUser, password: adminPass }
            : undefined,
    });
    const page = await context.newPage();
    await enterWorld(page);

    const results = [];
    await page.evaluate(() => window.__tenantSkybox?.setMode?.('manual'));
    for (const preset of PRESETS) {
        await page.evaluate((p) => window.__tenantSkybox?.setPreset(p), preset);
        await page.waitForTimeout(1200);
        const applied = await page.evaluate(() => window.__tenantSkybox?.getPreset?.());
        const file = path.join(ARTIFACT_DIR, `skybox-${preset}.png`);
        await page.screenshot({ path: file, fullPage: false });
        results.push({ preset, applied, file });
        console.log('saved', file, 'applied', applied);
    }

    fs.writeFileSync(
        path.join(ARTIFACT_DIR, 'skybox-screenshots.json'),
        JSON.stringify({ results, tenantUrl: TENANT_BASE }, null, 2),
    );
    await browser.close();
}

main().catch((e) => {
    console.error(e);
    process.exit(1);
});