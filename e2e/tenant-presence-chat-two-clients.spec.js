// e2e/tenant-presence-chat-two-clients.spec.js — 2 クライアントの presence / 参加通知
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { enterWorld, waitForSocketConnected } from './helpers/tenant-metaverse-agent.mjs';

const TENANT_ID = process.env.E2E_TENANT_ID || 'P-01';
const ARTIFACTS = process.env.MCP_ARTIFACTS_DIR || '/opt/cursor/artifacts';
const PRESENCE_POLL_TIMEOUT_MS =
    Number.parseInt(process.env.E2E_PRESENCE_POLL_TIMEOUT_MS || '', 10) || 240_000;

/**
 * @param {string} text
 * @param {string} displayName
 */
function systemMessageIndicatesJoin(text, displayName) {
    if (!/\bjoined\b|参加/i.test(text)) return false;
    if (text.includes(displayName)) return true;
    // サーバーが汎用表示名のとき（例: Guest joined）
    return /\bguest joined\b/i.test(text);
}

/**
 * @param {string} text
 * @param {string} displayName
 */
function systemMessageIndicatesLeave(text, displayName) {
    if (!text.includes(displayName)) return false;
    return /\bleft\b|退出/i.test(text);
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

test.describe('tenant presence and chat notices (two clients)', () => {
    test('B sees A avatar; A gets join and leave chat notices', async ({ browser }) => {
        test.setTimeout(1_200_000);

        const stamp = Date.now();
        const nameA = `PresenceA-${stamp}`;
        const nameB = `PresenceB-${stamp}`;

        const ctxA = await browser.newContext();
        const ctxB = await browser.newContext();
        const pageA = await ctxA.newPage();
        const pageB = await ctxB.newPage();

        try {
            await enterWorld(pageA, {
                tenantId: TENANT_ID,
                username: nameA,
                unlockPhysics: false,
                waitSocket: false,
            });
            await enterWorld(pageB, {
                tenantId: TENANT_ID,
                username: nameB,
                unlockPhysics: false,
                waitSocket: false,
            });

            await expect
                .poll(async () => (await readPresenceDebug(pageA)).socketId, {
                    timeout: PRESENCE_POLL_TIMEOUT_MS,
                })
                .toBeTruthy();
            await expect
                .poll(async () => (await readPresenceDebug(pageB)).socketId, {
                    timeout: PRESENCE_POLL_TIMEOUT_MS,
                })
                .toBeTruthy();

            const aInfo = await readPresenceDebug(pageA);
            const bInfo = await readPresenceDebug(pageB);
            expect(aInfo.socketId).not.toEqual(bInfo.socketId);

            await expect
                .poll(async () => (await readPresenceDebug(pageB)).remoteCount, {
                    timeout: PRESENCE_POLL_TIMEOUT_MS,
                })
                .toBeGreaterThanOrEqual(1);

            await expect
                .poll(async () => (await readPresenceDebug(pageA)).remoteCount, {
                    timeout: PRESENCE_POLL_TIMEOUT_MS,
                })
                .toBeGreaterThanOrEqual(1);

            await expect
                .poll(async () => {
                    const dbg = await readPresenceDebug(pageA);
                    return dbg.systemMessages.some((text) =>
                        systemMessageIndicatesJoin(text, nameB),
                    );
                }, { timeout: PRESENCE_POLL_TIMEOUT_MS })
                .toBe(true);

            await pageB.screenshot({
                path: path.join(ARTIFACTS, 'presence-two-clients-b-sees-a.png'),
                fullPage: false,
            });

            await ctxB.close();

            await expect
                .poll(async () => (await readPresenceDebug(pageA)).remoteCount, {
                    timeout: PRESENCE_POLL_TIMEOUT_MS,
                })
                .toBe(0);

            await expect
                .poll(async () => {
                    const dbg = await readPresenceDebug(pageA);
                    return dbg.systemMessages.some((text) =>
                        systemMessageIndicatesLeave(text, nameB),
                    );
                }, { timeout: PRESENCE_POLL_TIMEOUT_MS })
                .toBe(true);

            await pageA.screenshot({
                path: path.join(ARTIFACTS, 'presence-two-clients-a-leave-notice.png'),
                fullPage: false,
            });
        } finally {
            await ctxA.close().catch(() => {});
        }
    });
});