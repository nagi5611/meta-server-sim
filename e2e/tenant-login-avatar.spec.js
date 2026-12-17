// e2e/tenant-login-avatar.spec.js — 入場ゲート / E2E harness で avatarId が保存される
import { test, expect } from '@playwright/test';
import { enterWorld } from './helpers/tenant-metaverse-agent.mjs';

test.describe('tenant login avatar gate', () => {
    test('E2E harness persists selected avatar id', async ({ page }) => {
        await enterWorld(page, { tenantId: 'P-01', username: 'AvatarE2E' });
        const avatarId = await page.evaluate(() =>
            localStorage.getItem('metaverseAvatarId:P-01'),
        );
        expect(avatarId).toBeTruthy();
        const active = await page.evaluate(async () => {
            const r = await fetch('/P-01/api/active-avatar', { credentials: 'include' });
            return r.json();
        });
        expect(active.path || active.glbPath).toMatch(/^avatars\//);
    });

    test('fromLobby query sets avatar id without opening gate', async ({ page }) => {
        const fakeId = 'a2222222-2222-4222-8222-222222222222';
        await page.goto(`/P-01/?fromLobby=1&avatarId=${fakeId}&displayName=LobbyJoin`, {
            waitUntil: 'domcontentloaded',
        });
        const gateHidden = await page.locator('#tenant-login-gate').isHidden();
        expect(gateHidden).toBe(true);
        const stored = await page.evaluate(() => localStorage.getItem('metaverseAvatarId:P-01'));
        expect(stored).toBe(fakeId);
        const storedName = await page.evaluate(() => localStorage.getItem('username'));
        expect(storedName).toBe('LobbyJoin');
    });
});
