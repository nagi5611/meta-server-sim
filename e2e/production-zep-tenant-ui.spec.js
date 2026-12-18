// e2e/production-zep-tenant-ui.spec.js — ZEP chrome on live tenant (PR #146 prod verify)
import { test, expect } from '@playwright/test';
import {
    TENANT_ID,
    gotoTenantMetaverse,
    openZepSettings,
    installTenantE2EHarness,
    setGuestUsername,
} from './helpers/tenant-metaverse.mjs';

const ART = '/opt/cursor/artifacts/pr146-verify';

test.describe('production ZEP tenant UI', () => {
    test('desktop chrome, sheets, and legacy wiring after enter world', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 800 });
        await setGuestUsername(page, `ZepProd${Date.now().toString(36).slice(-6)}`);
        await gotoTenantMetaverse(page, TENANT_ID);

        await expect(page.locator('body.zep-ui-enabled')).toBeAttached();
        await expect(page.locator('#zep-ui-root .zep-chrome')).toBeVisible();
        await expect(page.locator('#zep-ui-root .rail')).toBeVisible();
        await expect(page.locator('#zep-ui-root .dtop')).toBeVisible();
        await expect(page.locator('#zep-ui-root .ddock')).toBeVisible();
        await expect(page.locator('#zep-ui-root .chat-desk')).toBeVisible();
        await expect(page.locator('#zep-ui-root .dtop [data-zep-action="open-notice"]')).toBeVisible();
        await expect(page.locator('#zep-ui-root .chat-tabs .tab[data-chat-tab="all"]')).toBeVisible();
        await expect(page.locator('#zep-chat-body-mount #chat-container')).toBeVisible();

        for (const sheet of ['menu', 'people', 'notice', 'invite', 'apps', 'profile']) {
            await expect(page.locator(`.sheet[data-sheet="${sheet}"]`)).toBeAttached();
        }

        await page.screenshot({ path: `${ART}/zep-desktop-inworld.png`, fullPage: true });

        await openZepSettings(page);
        await expect(page.locator('.sheet[data-sheet="settings"].on')).toBeVisible();
        await page.screenshot({ path: `${ART}/zep-desktop-settings-sheet.png`, fullPage: true });
        await page.locator('#zep-ui-root .sheet[data-sheet="settings"].on .sheet-close').click();
        await expect(page.locator('#settings-modal.visible')).toHaveCount(0);

        await page.locator('#zep-ui-root .dtop [data-zep-action="open-notice"]').click();
        await expect(page.locator('.sheet[data-sheet="notice"].on')).toBeVisible();
        await page.screenshot({ path: `${ART}/zep-desktop-notice-sheet.png`, fullPage: true });
        await page.keyboard.press('Escape');
        await expect(page.locator('.sheet.on')).toHaveCount(0);

        await expect(page.locator('#mic-btn')).toBeAttached();
        await expect(page.locator('#stamp-btn')).toBeAttached();
    });

    test('mobile topbar, menu sheet, joystick and chatbar', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await setGuestUsername(page, `ZepMob${Date.now().toString(36).slice(-6)}`);
        // Harness forces keyboard mode and hides mobile stick UI — use guest + touch like real mobile.
        await page.addInitScript(() => {
            try {
                localStorage.setItem('metaverse-control-scheme', 'touch');
            } catch {
                /* ignore */
            }
            Object.defineProperty(navigator, 'maxTouchPoints', { get: () => 5, configurable: true });
        });
        await page.goto(`/${TENANT_ID}/`);
        await expect
            .poll(async () => page.locator('html').getAttribute('data-tenant-metaverse-ready'))
            .toBe('true');

        await expect(page.locator('#zep-ui-root .topbar')).toBeVisible();
        await expect(page.locator('#zep-ui-root .ddock')).toBeHidden();
        await expect(page.locator('#zep-ui-root .chat-desk')).toBeHidden();

        await page.locator('#zep-ui-root .topbar [data-zep-action="open-menu"]').click();
        await expect(page.locator('.sheet[data-sheet="menu"].on')).toBeVisible();
        await page.screenshot({ path: `${ART}/zep-mobile-menu.png`, fullPage: true });
        await page.keyboard.press('Escape');

        await expect(page.locator('#zep-ui-root .joystick')).toBeVisible({ timeout: 30_000 });
        await expect(page.locator('#joystick-left-zone')).toBeAttached();
        await expect(page.locator('#mobile-jump-btn.jump')).toBeVisible();
        await expect(page.locator('#zep-mobile-input-mount textarea#chat-input')).toBeVisible();
        await page.screenshot({ path: `${ART}/zep-mobile-stick-chatbar.png`, fullPage: true });
    });
});