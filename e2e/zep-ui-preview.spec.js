// e2e/zep-ui-preview.spec.js — ZEP chrome smoke (metaverse-simple 非依存)
import { test, expect } from '@playwright/test';

test.describe('zep ui preview', () => {
    test('desktop chat desk clears bottom dock', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 800 });
        await page.goto('/zep-ui-preview.html', { waitUntil: 'networkidle' });
        await expect(page.locator('body.zep-ui-enabled')).toBeAttached({ timeout: 10_000 });
        await expect(page.locator('#zep-ui-root .ddock.zep-desktop-only')).toBeVisible({ timeout: 15_000 });
        await expect(page.locator('#zep-chat-desk-mount #chat-input-container')).toBeVisible();
        const overlap = await page.evaluate(() => {
            const input = document.querySelector('#zep-chat-desk-mount #chat-input-container');
            const dock = document.querySelector('#zep-ui-root .ddock');
            if (!input || !dock) return { ok: false };
            const a = input.getBoundingClientRect();
            const b = dock.getBoundingClientRect();
            const gap = b.top - (a.top + a.height);
            return { ok: gap >= 4, gap };
        });
        expect(overlap.ok, `chat input should sit above dock (gap=${overlap.gap})`).toBe(true);
    });

    test('settings content scrolls on audio tab', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 640 });
        await page.goto('/zep-ui-preview.html');
        await page.locator('[data-zep-legacy="settings"]').first().click();
        await expect(page.locator('.sheet[data-sheet="settings"].on')).toBeVisible();
        await page.evaluate(() => {
            document.querySelectorAll('.settings-section').forEach((el) => el.classList.remove('active'));
            document.getElementById('audio-section')?.classList.add('active');
        });
        const scrollable = await page.evaluate(() => {
            const el = document.querySelector('#zep-settings-mount #settings-content');
            if (!el) return null;
            return {
                scrollHeight: el.scrollHeight,
                clientHeight: el.clientHeight,
            };
        });
        expect(scrollable).toBeTruthy();
        expect(scrollable.scrollHeight).toBeGreaterThan(scrollable.clientHeight);
        const scrolled = await page.locator('#zep-settings-mount #settings-content').evaluate((el) => {
            el.scrollTop = el.scrollHeight;
            return el.scrollTop > 8;
        });
        expect(scrolled).toBe(true);
        await page.screenshot({
            path: '/opt/cursor/artifacts/zep-settings-audio-scroll.png',
            fullPage: true,
        });
    });

    test('desktop chrome and settings sheet', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 800 });
        await page.goto('/zep-ui-preview.html', { waitUntil: 'networkidle' });
        await expect(page.locator('body.zep-ui-enabled')).toBeAttached({ timeout: 10_000 });
        await expect(page.locator('#zep-ui-root .ddock.zep-desktop-only')).toBeVisible({ timeout: 15_000 });
        await page.locator('[data-zep-legacy="settings"]').first().click();
        await expect(page.locator('.sheet[data-sheet="settings"].on')).toBeVisible();
        await expect(page.locator('#settings-modal')).toHaveClass(/visible/);
        await page.screenshot({ path: '/opt/cursor/artifacts/zep-ui-desktop-settings.png', fullPage: true });
        await page.locator('#zep-ui-root .sheet[data-sheet="settings"].on .sheet-close').click();
        await expect(page.locator('#settings-modal.visible')).toHaveCount(0, { timeout: 5000 });
    });

    test('mobile menu sheet', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await page.goto('/zep-ui-preview.html');
        await expect(page.locator('#zep-ui-root .topbar')).toBeVisible();
        await page.locator('#zep-ui-root .topbar [data-zep-action="open-menu"]').click();
        await expect(page.locator('.sheet[data-sheet="menu"].on')).toBeVisible();
        await page.screenshot({ path: '/opt/cursor/artifacts/zep-ui-mobile-menu.png', fullPage: true });
    });

    test('mobile joystick and jump visible', async ({ page }) => {
        await page.setViewportSize({ width: 402, height: 874 });
        await page.goto('/zep-ui-preview.html');
        await expect(page.locator('#zep-ui-root .app > .joystick')).toBeVisible();
        await expect(page.locator('#zep-ui-root .app > #mobile-jump-btn.jump')).toBeVisible();
        await page.screenshot({
            path: '/opt/cursor/artifacts/zep-ui-mobile-stick-jump-402x874.png',
            fullPage: true,
        });
    });

    test('mobile joystick jump and chatbar input', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await page.goto('/zep-ui-preview.html');
        await expect(page.locator('#zep-ui-root .app > .joystick')).toBeVisible();
        await expect(page.locator('#joystick-left-zone')).toBeAttached();
        await expect(page.locator('#zep-ui-root .app > #mobile-jump-btn.jump')).toBeVisible();
        await expect(page.locator('#zep-mobile-input-mount textarea#chat-input')).toBeVisible();
        await page.screenshot({ path: '/opt/cursor/artifacts/zep-ui-mobile-stick-chat.png', fullPage: true });
    });
});