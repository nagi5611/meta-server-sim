// e2e/zep-ui-preview.spec.js — ZEP chrome smoke (metaverse-simple 非依存)
import { test, expect } from '@playwright/test';

test.describe('zep ui preview', () => {
    test('desktop chrome and settings sheet', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 800 });
        await page.goto('/zep-ui-preview.html');
        await expect(page.locator('#zep-ui-root .ddock')).toBeVisible({ timeout: 10_000 });
        await page.locator('[data-zep-legacy="settings"]').first().click();
        await expect(page.locator('.sheet[data-sheet="settings"].on')).toBeVisible();
        await expect(page.locator('#settings-modal')).toHaveClass(/visible/);
        await page.screenshot({ path: '/opt/cursor/artifacts/zep-ui-desktop-settings.png', fullPage: true });
        await page.locator('#settings-close-btn').click();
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

    test('mobile joystick jump and chatbar input', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await page.goto('/zep-ui-preview.html');
        await expect(page.locator('#zep-ui-root .joystick')).toBeVisible();
        await expect(page.locator('#joystick-left-zone')).toBeAttached();
        await expect(page.locator('#mobile-jump-btn.jump')).toBeVisible();
        await expect(page.locator('#zep-mobile-input-mount textarea#chat-input')).toBeVisible();
        await page.screenshot({ path: '/opt/cursor/artifacts/zep-ui-mobile-stick-chat.png', fullPage: true });
    });
});