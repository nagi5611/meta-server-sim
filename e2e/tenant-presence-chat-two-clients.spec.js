// e2e/tenant-presence-chat-two-clients.spec.js — 2 クライアントの presence / 参加通知
import { test, expect } from '@playwright/test';
import {
    installTenantE2EHarness,
    setGuestUsername,
    waitForSocketConnected,
    unlockGameplayPhysics,
    dismissBlockingModals,
} from './helpers/tenant-metaverse-agent.mjs';

const TENANT_ID = process.env.E2E_TENANT_ID || 'P-01';

/**
 * @param {import('@playwright/test').Page} page
 */
async function waitMetaverseReady(page) {
    await expect
        .poll(
            async () =>
                page.evaluate(() => document.documentElement.dataset.tenantMetaverseReady === 'true'),
            { timeout: 120_000 },
        )
        .toBe(true);
    await waitForSocketConnected(page);
    await dismissBlockingModals(page);
    await unlockGameplayPhysics(page);
}

/**
 * @param {import('@playwright/test').Page} page
 */
async function readPresenceDebug(page) {
    return page.evaluate(() => {
        const e2e = window.__tenantE2E;
        return {
            remoteCount: e2e?.getRemotePlayerCount?.() ?? 0,
            remoteIds: e2e?.getRemotePlayerIds?.() ?? [],
            systemMessages: e2e?.getChatSystemMessageTexts?.() ?? [],
            socketId: e2e?.getSocket?.()?.id ?? null,
        };
    });
}

/**
 * @param {import('@playwright/test').Browser} browser
 * @param {string} username
 */
async function openGuestContext(browser, username) {
    const context = await browser.newContext();
    const page = await context.newPage();
    await installTenantE2EHarness(page);
    await setGuestUsername(page, username);
    const tenantPath = `/${encodeURIComponent(TENANT_ID)}/`;
    await page.goto(tenantPath, { waitUntil: 'domcontentloaded', timeout: 120_000 });
    await waitMetaverseReady(page);
  return { context, page };
}

test.describe('tenant presence and chat notices (two clients)', () => {
    test('B sees A avatar; A gets join and leave chat notices', async ({ browser }) => {
        const stamp = Date.now();
        const nameA = `PresenceA-${stamp}`;
        const nameB = `PresenceB-${stamp}`;

        const clientA = await openGuestContext(browser, nameA);
        const clientB = await openGuestContext(browser, nameB);

        try {
            const aBefore = await readPresenceDebug(clientA.page);
            const bBefore = await readPresenceDebug(clientB.page);
            expect(aBefore.socketId).toBeTruthy();
            expect(bBefore.socketId).toBeTruthy();
            expect(aBefore.socketId).not.toEqual(bBefore.socketId);

            await expect
                .poll(async () => (await readPresenceDebug(clientB.page)).remoteCount, {
                    timeout: 90_000,
                })
                .toBeGreaterThanOrEqual(1);

            await expect
                .poll(async () => (await readPresenceDebug(clientA.page)).remoteCount, {
                    timeout: 90_000,
                })
                .toBeGreaterThanOrEqual(1);

            const joinNoticeDeadline = Date.now() + 90_000;
            let joinSeen = false;
            while (Date.now() < joinNoticeDeadline && !joinSeen) {
                const dbg = await readPresenceDebug(clientA.page);
                joinSeen = dbg.systemMessages.some(
                    (text) => text.includes(nameB) && text.includes('参加'),
                );
                if (!joinSeen) await clientA.page.waitForTimeout(500);
            }
            expect(joinSeen).toBe(true);

            await clientB.context.close();

            await expect
                .poll(async () => (await readPresenceDebug(clientA.page)).remoteCount, {
                    timeout: 90_000,
                })
                .toBe(0);

            const leaveNoticeDeadline = Date.now() + 90_000;
            let leaveSeen = false;
            while (Date.now() < leaveNoticeDeadline && !leaveSeen) {
                const dbg = await readPresenceDebug(clientA.page);
                leaveSeen = dbg.systemMessages.some(
                    (text) => text.includes(nameB) && text.includes('退出'),
                );
                if (!leaveSeen) await clientA.page.waitForTimeout(500);
            }
            expect(leaveSeen).toBe(true);
        } finally {
            await clientA.context.close().catch(() => {});
        }
    });
});