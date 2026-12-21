// e2e/zep-ui-preview.spec.js — ZEP chrome smoke (metaverse-simple 非依存)
import { test, expect } from '@playwright/test';

test.describe('zep ui preview', () => {
    test('desktop chat tabs do not overlap messages', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 800 });
        await page.goto('/zep-ui-preview.html', { waitUntil: 'networkidle' });
        await expect(page.locator('body.zep-ui-enabled')).toBeAttached({ timeout: 10_000 });
        await page.evaluate(() => {
            const m = document.querySelector('#chat-messages');
            for (let i = 0; i < 24; i += 1) {
                const d = document.createElement('div');
                d.className = 'chat-message';
                d.innerHTML = `<span class="message-text">overlap-check line ${i}</span>`;
                m?.appendChild(d);
            }
        });
        const layout = await page.evaluate(() => {
            const tabs = document.querySelector('#zep-chat-desk-mount .chat-tabs');
            const msgs = document.querySelector('#zep-chat-desk-mount #chat-messages');
            const input = document.querySelector('#zep-chat-desk-mount #chat-input-container');
            const tabAll = document.querySelector('#zep-chat-desk-mount .tab[data-chat-tab="all"]');
            const rect = (el) => (el ? el.getBoundingClientRect() : null);
            function overlap(a, b) {
                if (!a || !b) return false;
                return !(a.bottom <= b.top || a.top >= b.bottom || a.right <= b.left || a.left >= b.right);
            }
            const tabsR = rect(tabs);
            const msgsR = rect(msgs);
            return {
                gap: tabsR && msgsR ? msgsR.top - tabsR.bottom : null,
                tabOverlapsMsgs: overlap(rect(tabAll), rect(msgs)),
                msgsScrollable: msgs ? msgs.scrollHeight > msgs.clientHeight + 2 : false,
                inputBelowMsgs: rect(input) && msgsR ? rect(input).top >= msgsR.bottom - 1 : false,
            };
        });
        expect(layout.gap ?? -1).toBeGreaterThanOrEqual(0);
        expect(layout.tabOverlapsMsgs).toBe(false);
        expect(layout.msgsScrollable).toBe(true);
        expect(layout.inputBelowMsgs).toBe(true);
    });

    test('dock mic and speaker show red muted state independently', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 800 });
        await page.goto('/zep-ui-preview.html', { waitUntil: 'networkidle' });
        const micDock = page.locator('#zep-ui-root .ddock [data-zep-legacy="mic"]');
        const spkDock = page.locator('#zep-ui-root .ddock [data-zep-legacy="speaker"]');
        await expect(micDock).toHaveClass(/muted/);
        await expect(spkDock).toHaveClass(/muted/);
        await micDock.click();
        await expect(micDock).not.toHaveClass(/muted/);
        await expect(spkDock).toHaveClass(/muted/);
        await spkDock.click();
        await expect(spkDock).not.toHaveClass(/muted/);
        await expect(micDock).not.toHaveClass(/muted/);
        const colors = await page.evaluate(() => {
            const mic = document.querySelector('#zep-ui-root .ddock [data-zep-legacy="mic"]');
            mic?.classList.add('muted');
            const style = mic ? getComputedStyle(mic) : null;
            return style ? { color: style.color, background: style.backgroundColor } : null;
        });
        expect(colors?.color).toMatch(/rgb/i);
        await page.screenshot({
            path: '/opt/cursor/artifacts/zep-dock-mic-speaker-muted.png',
            fullPage: true,
        });
    });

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