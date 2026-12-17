// e2e/production-vrm-lobby-join.spec.js — ロビー → VRM カタログ準備 → テナント入場（本番）
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { installTenantE2EHarness, expectMetaverseReady } from './helpers/tenant-metaverse.mjs';

const LOBBY_ORIGIN = (process.env.E2E_LOBBY_ORIGIN || 'https://m.mmh-virtual.jp').replace(/\/$/, '');
const TENANT_ORIGIN = (process.env.E2E_BASE_URL || 'https://sim.mmh-virtual.jp').replace(/\/$/, '');
const TENANT_ID = process.env.E2E_TENANT_ID || 'P-01';
const LOBBY_WORLD_ID = process.env.E2E_LOBBY_WORLD_ID || 'tenant-p-01';
const ARTIFACT_DIR = '/opt/cursor/artifacts';

test.describe('production VRM lobby join', () => {
    test('catalog + VRMA smoke and lobby UI join loads VRM on tenant', async ({ page, request }) => {
        fs.mkdirSync(ARTIFACT_DIR, { recursive: true });

        const catalogRes = await request.get(`${LOBBY_ORIGIN}/api/avatar-catalog`);
        expect(catalogRes.ok(), `avatar-catalog HTTP ${catalogRes.status()}`).toBeTruthy();
        const catalog = await catalogRes.json();
        expect(catalog.ok).toBe(true);
        expect(Array.isArray(catalog.entries)).toBe(true);
        expect(catalog.entries.length).toBeGreaterThan(0);
        const catalogEntryId = String(catalog.entries[0].id || '').trim();
        expect(catalogEntryId).toBeTruthy();

        const vrmaRes = await request.get(`${TENANT_ORIGIN}/shared/vrm-animations/idle.vrma`);
        expect(vrmaRes.status()).toBe(200);

        const vrmNetworkHits = [];
        page.on('response', (res) => {
            const url = res.url();
            if (/\.vrm($|[?#])/i.test(url) || url.includes('/shared/vrm-animations/')) {
                vrmNetworkHits.push({ url, status: res.status() });
            }
        });

        await installTenantE2EHarness(page);
        await page.addInitScript((entryId) => {
            try {
                localStorage.setItem('lobbySelectedCatalogEntryId', entryId);
            } catch {
                /* ignore */
            }
        }, catalogEntryId);

        await page.goto(`${LOBBY_ORIGIN}/`, { waitUntil: 'domcontentloaded' });

        const worldCard = page.locator(`.card[data-id="${LOBBY_WORLD_ID}"]`);
        await expect(worldCard).toBeVisible({ timeout: 60_000 });
        await page.screenshot({
            path: path.join(ARTIFACT_DIR, 'production-vrm-lobby-home.png'),
            fullPage: true,
        });

        await worldCard.click();

        const joinScrim = page.locator('#join-scrim');
        await expect(joinScrim).toBeVisible({ timeout: 20_000 });
        await expect(page.locator('.avatar-gallery__card').first()).toBeVisible({ timeout: 20_000 });

        const displayName = `VrmE2E${Date.now().toString().slice(-7)}`;
        await page.locator('#display-name').fill(displayName);

        await page.screenshot({
            path: path.join(ARTIFACT_DIR, 'production-vrm-lobby-join-dialog.png'),
            fullPage: false,
        });

        await Promise.all([
            page.waitForURL(
                (url) =>
                    url.hostname.includes('sim.mmh-virtual.jp') &&
                    url.pathname.includes(`/${TENANT_ID}`) &&
                    url.searchParams.get('fromLobby') === '1' &&
                    Boolean(url.searchParams.get('avatarId')),
                { timeout: 120_000 },
            ),
            page.locator('#join-go').click(),
        ]);

        const landed = new URL(page.url());
        expect(landed.searchParams.get('fromLobby')).toBe('1');
        const avatarIdFromUrl = String(landed.searchParams.get('avatarId') || '').trim();
        expect(avatarIdFromUrl).toBeTruthy();

        await expect(page.locator('#tenant-login-gate')).toBeHidden({ timeout: 30_000 });

        await expectMetaverseReady(page);

        const activeAvatar = await page.evaluate(async (tenantId) => {
            const res = await fetch(`/${tenantId}/api/active-avatar`, { credentials: 'include' });
            return { ok: res.ok, status: res.status, body: await res.json().catch(() => ({})) };
        }, TENANT_ID);

        expect(activeAvatar.ok, `active-avatar ${activeAvatar.status}`).toBe(true);
        const assetPath = String(
            activeAvatar.body?.path || activeAvatar.body?.glbPath || activeAvatar.body?.vrmPath || '',
        );
        const formatVrm =
            activeAvatar.body?.format === 'vrm' ||
            /\.vrm($|[?#])/i.test(assetPath) ||
            vrmNetworkHits.some((h) => h.status === 200 && /\.vrm($|[?#])/i.test(h.url));

        expect(formatVrm, `expected VRM asset; path=${assetPath} network=${JSON.stringify(vrmNetworkHits)}`).toBe(
            true,
        );

        await page.screenshot({
            path: path.join(ARTIFACT_DIR, 'production-vrm-tenant-ready.png'),
            fullPage: false,
        });

        const harnessOk = await page.evaluate(() => Boolean(window.__tenantE2E?.holdMovementForE2e));
        if (harnessOk) {
            await page.keyboard.down('KeyW');
            await page.waitForTimeout(800);
            await page.keyboard.up('KeyW');
        }

        const evidence = {
            catalogEntryId,
            lobbyWorldId: LOBBY_WORLD_ID,
            tenantId: TENANT_ID,
            finalUrl: page.url(),
            avatarIdFromUrl,
            activeAvatar: activeAvatar.body,
            vrmNetworkHits,
            harnessMovement: harnessOk,
        };
        fs.writeFileSync(
            path.join(ARTIFACT_DIR, 'production-vrm-lobby-join-evidence.json'),
            JSON.stringify(evidence, null, 2),
            'utf8',
        );
    });
});