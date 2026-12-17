// e2e/production-vrm-avatar-catalog.spec.js — 本番: CC0 カタログ / ロビーギャラリー / fromLobby
import { test, expect } from '@playwright/test';
import path from 'node:path';

const LOBBY_ORIGIN = (process.env.E2E_LOBBY_ORIGIN || 'https://m.mmh-virtual.jp').replace(/\/$/, '');
const TENANT_ID = process.env.E2E_TENANT_ID || 'P-01';
const ARTIFACT_DIR = '/opt/cursor/artifacts';

test.describe('production VRM avatar catalog', () => {
    test('lobby GET /api/avatar-catalog returns enabled CC0 entries', async ({ request }) => {
        const res = await request.get(`${LOBBY_ORIGIN}/api/avatar-catalog`);
        expect(res.ok(), `status ${res.status()}`).toBeTruthy();
        const data = await res.json();
        expect(data.ok).toBe(true);
        expect(Array.isArray(data.entries)).toBe(true);
        expect(data.entries.length).toBeGreaterThan(0);
        for (const e of data.entries) {
            expect(e.license).toBe('CC0');
            expect(e.id).toBeTruthy();
            expect(e.name).toBeTruthy();
        }
    });

    test('lobby join dialog loads 3D avatar gallery cards', async ({ page }) => {
        await page.goto(`${LOBBY_ORIGIN}/`, { waitUntil: 'domcontentloaded' });
        const worldCard = page.locator('.grid .card:not(.off)').first();
        await expect(worldCard).toBeVisible({ timeout: 60_000 });
        await worldCard.click();
        const gallery = page.locator('#jAvatarGallery');
        await expect(gallery).toBeVisible({ timeout: 30_000 });
        const cards = gallery.locator('.avatar-gallery__card');
        await expect(cards.first()).toBeVisible({ timeout: 30_000 });
        const count = await cards.count();
        expect(count).toBeGreaterThan(0);
        await page.screenshot({
            path: path.join(ARTIFACT_DIR, 'production-lobby-avatar-gallery.png'),
            fullPage: false,
        });
    });

    test('tenant fromLobby=1 sets avatar id and hides login gate', async ({ page }) => {
        const fakeId = 'a3333333-3333-4333-8333-333333333333';
        await page.addInitScript(() => {
            window.__TENANT_E2E_HARNESS__ = '1';
        });
        await page.goto(
            `/${TENANT_ID}/?fromLobby=1&avatarId=${fakeId}&displayName=ProdFromLobby`,
            { waitUntil: 'domcontentloaded' },
        );
        await expect(page.locator('#tenant-login-gate')).toBeHidden({ timeout: 30_000 });
        const stored = await page.evaluate(
            (tid) => localStorage.getItem(`metaverseAvatarId:${tid}`),
            TENANT_ID,
        );
        expect(stored).toBe(fakeId);
        await page.screenshot({
            path: path.join(ARTIFACT_DIR, 'production-tenant-fromlobby-gate.png'),
            fullPage: false,
        });
    });

    test('tenant lists avatars API on production', async ({ request }) => {
        const res = await request.get(`/${TENANT_ID}/api/avatars`);
        expect(res.ok()).toBeTruthy();
        const data = await res.json();
        expect(Array.isArray(data.avatars)).toBe(true);
    });
});