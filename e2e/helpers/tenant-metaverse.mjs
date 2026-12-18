// e2e/helpers/tenant-metaverse.mjs — テナントメタバース E2E 共通ヘルパー
import { expect } from '@playwright/test';

export const TENANT_ID = process.env.E2E_TENANT_ID || 'P-01';
export const ADMIN_USER = process.env.ADMIN_USERNAME || 'admin';
export const ADMIN_PASS = process.env.ADMIN_PASSWORD || 'dev-admin-password-16';
export const HAS_GEMINI = Boolean(String(process.env.GEMINI_API_KEY || '').trim());

/**
 * E2E 用 harness フラグと操作方式を事前設定
 * @param {import('@playwright/test').Page} page
 */
export async function installTenantE2EHarness(page) {
    await page.addInitScript(() => {
        window.__TENANT_E2E_HARNESS__ = '1';
        document.documentElement.dataset.e2eHarness = '1';
        try {
            localStorage.setItem('metaverse-control-scheme', 'keyboard');
            localStorage.setItem('tenant-room-presence-overlay-collapsed', '0');
        } catch {
            /* ignore */
        }
    });
}

/**
 * 開発者モードを localStorage で有効化（ページ読み込み前に呼ぶ）
 * @param {import('@playwright/test').Page} page
 */
export async function enableDeveloperMode(page) {
    await page.addInitScript(() => {
        try {
            const raw = localStorage.getItem('metaverse-settings');
            let settings = {};
            if (raw) {
                const parsed = JSON.parse(raw);
                if (parsed && typeof parsed === 'object') {
                    settings = parsed;
                }
            }
            settings.developerMode = true;
            localStorage.setItem('metaverse-settings', JSON.stringify(settings));
        } catch {
            try {
                localStorage.setItem(
                    'metaverse-settings',
                    JSON.stringify({ developerMode: true }),
                );
            } catch {
                /* ignore */
            }
        }
    });
}

/** FDS 煙ヘッドデバッグ球の mesh 名 */
export const FDS_SMOKE_HEAD_DEBUG_MESH_NAME = 'fds-smoke-head-debug';

/** in-world 煙再生パネルの mesh 名 */
export const FDS_SMOKE_CONTROL_PANEL_MESH_NAME = 'fds-smoke-control-panel';

/**
 * シーン内の煙再生パネル数（__tenantE2E 必須）
 * @param {import('@playwright/test').Page} page
 */
export async function getFdsSmokeControlPanelCounts(page) {
    return page.evaluate((meshName) => {
        const e2e = window.__tenantE2E;
        if (!e2e?.countMeshesNamed) {
            throw new Error('__tenantE2E.countMeshesNamed missing — use installTenantE2EHarness');
        }
        return e2e.countMeshesNamed(meshName);
    }, FDS_SMOKE_CONTROL_PANEL_MESH_NAME);
}

/**
 * シーン内のヘッドデバッグ球数（__tenantE2E 必須）
 * @param {import('@playwright/test').Page} page
 */
export async function getHeadDebugBallCounts(page) {
    return page.evaluate((meshName) => {
        const e2e = window.__tenantE2E;
        if (!e2e?.countMeshesNamed) {
            throw new Error('__tenantE2E.countMeshesNamed missing — use installTenantE2EHarness');
        }
        return e2e.countMeshesNamed(meshName);
    }, FDS_SMOKE_HEAD_DEBUG_MESH_NAME);
}

/**
 * 一意のゲスト名を localStorage に設定
 * @param {import('@playwright/test').Page} page
 * @param {string} username
 */
export async function setGuestUsername(page, username) {
    await page.addInitScript((name) => {
        try {
            localStorage.setItem('username', name);
        } catch {
            /* ignore */
        }
    }, username);
}

/**
 * 管理画面ワンタイム token を E2E 用にメモリへ渡す（sessionStorage は使わない）
 * @param {import('@playwright/test').Page} page
 * @param {string} token
 */
export async function setAdminToken(page, token) {
    const baseUrl = process.env.E2E_BASE_URL || 'http://localhost:3003';
    const cookieUrl = baseUrl.replace(/\/$/, '');
    await page.context().addCookies([
        {
            name: 'metaverseAdminToken',
            value: token,
            url: cookieUrl,
            httpOnly: true,
            sameSite: 'Lax',
            path: '/',
        },
    ]);
    await page.addInitScript((t) => {
        window.__TENANT_PENDING_ADMIN_METAVERSE_TOKEN__ = t;
    }, token);
}

/**
 * メタバース初期化完了まで待つ
 * @param {import('@playwright/test').Page} page
 */
export async function expectMetaverseReady(page) {
    const readyMs = Number(process.env.E2E_METAVERSE_READY_MS || 120_000);
    const worldNameMs = Number(process.env.E2E_METAVERSE_WORLD_NAME_MS || 180_000);
    const consoleLines = [];
    page.on('console', (msg) => {
        consoleLines.push(`[${msg.type()}] ${msg.text()}`);
    });
    page.on('pageerror', (err) => {
        consoleLines.push(`[pageerror] ${err}`);
    });

    const controlOverlay = page.locator('#control-scheme-keyboard-btn');
    if (await controlOverlay.isVisible({ timeout: 3000 }).catch(() => false)) {
        await controlOverlay.click();
    }

    await expect(page.locator('#canvas')).toBeVisible({ timeout: 30_000 });
    await expect
        .poll(async () => page.locator('html').getAttribute('data-tenant-metaverse-ready'), {
            timeout: readyMs,
        })
        .toBe('true');

    const fatal = consoleLines.filter(
        (t) =>
            t.includes('Maximum call stack size exceeded') ||
            t.includes('init failed') ||
            t.includes("Cannot read properties of undefined (reading 'image')"),
    );
    expect(fatal, `console fatal errors: ${fatal.join(' | ')}`).toEqual([]);

    await expect
        .poll(async () => page.locator('#world-name').textContent(), { timeout: worldNameMs })
        .not.toBe('-');
    await expect(page.locator('#menu-bar')).toBeVisible();
}

/**
 * テナント URL へ遷移して初期化完了を待つ
 * @param {import('@playwright/test').Page} page
 * @param {string} [tenantId]
 */
export async function gotoTenantMetaverse(page, tenantId = TENANT_ID) {
    await installTenantE2EHarness(page);
    await page.goto(`/${tenantId}/`);
    await expectMetaverseReady(page);
}

/**
 * Socket.io 接続完了を待つ
 * @param {import('@playwright/test').Page} page
 */
export async function waitForSocketConnected(page, timeoutMs) {
    const socketReadyMs = Number(
        timeoutMs ?? process.env.E2E_SOCKET_READY_MS ?? 120_000,
    );
    await expect
        .poll(async () => page.evaluate(() => Boolean(window.__tenantE2E?.getSocket?.())), {
            timeout: socketReadyMs,
        })
        .toBe(true);

    await page.evaluate(async (waitMs) => {
        const sock = window.__tenantE2E?.getSocket?.();
        if (!sock) throw new Error('waitForSocketConnected: socket missing');
        if (sock.connected) return;
        await new Promise((resolve, reject) => {
            const deadline = Date.now() + waitMs;
            const cleanup = () => {
                clearInterval(tick);
                sock.off('connect', onConnect);
                sock.off('connect_error', onErr);
            };
            const onConnect = () => {
                cleanup();
                resolve();
            };
            const onErr = (err) => {
                cleanup();
                reject(err instanceof Error ? err : new Error(String(err)));
            };
            const tick = setInterval(() => {
                if (sock.connected) {
                    cleanup();
                    resolve();
                    return;
                }
                if (Date.now() > deadline) {
                    cleanup();
                    reject(new Error('socket connect timeout'));
                }
            }, 300);
            sock.on('connect', onConnect);
            sock.on('connect_error', onErr);
        });
    }, socketReadyMs);

    await expect
        .poll(
            async () => {
                try {
                    return await page.evaluate(async () => {
                        const e2e = window.__tenantE2E;
                        if (!e2e?.getSocket) return false;
                        const deadline = Date.now() + 4000;
                        let consecutive = 0;
                        while (Date.now() < deadline) {
                            const sock = e2e.getSocket();
                            const ping = e2e.getNetworkManager?.()?.getPingStatus?.();
                            if (sock?.connected && !ping?.reconnecting) {
                                consecutive += 1;
                                if (consecutive >= 2) return true;
                            } else {
                                consecutive = 0;
                            }
                            await new Promise((resolve) => setTimeout(resolve, 350));
                        }
                        return false;
                    });
                } catch (err) {
                    const msg = err instanceof Error ? err.message : String(err);
                    if (msg.includes('Execution context was destroyed')) {
                        return false;
                    }
                    throw err;
                }
            },
            { timeout: socketReadyMs },
        )
        .toBe(true);
}

/**
 * Socket.io で ack 付きイベントを送る（__tenantE2E 必須）
 * @param {import('@playwright/test').Page} page
 * @param {string} event
 * @param {unknown} data
 * @param {number} [timeoutMs]
 */
export async function emitSocketAck(page, event, data = {}, timeoutMs = 15_000) {
    /** @type {unknown} */
    let ack;
    await expect
        .poll(
            async () => {
                try {
                    await waitForSocketConnected(page);
                    ack = await page.evaluate(
                        async ({ eventName, payload, timeout }) => {
                            const sock = window.__tenantE2E?.getSocket?.();
                            if (!sock?.connected) {
                                throw new Error('socket not connected');
                            }
                            return await new Promise((resolve, reject) => {
                                const timer = setTimeout(
                                    () => reject(new Error(`socket ack timeout: ${eventName}`)),
                                    timeout,
                                );
                                sock.emit(eventName, payload, (response) => {
                                    clearTimeout(timer);
                                    resolve(response);
                                });
                            });
                        },
                        { eventName: event, payload: data, timeout: timeoutMs },
                    );
                    return true;
                } catch (err) {
                    const msg = err instanceof Error ? err.message : String(err);
                    if (
                        msg.includes('socket not connected') ||
                        msg.includes('Execution context was destroyed')
                    ) {
                        return false;
                    }
                    throw err;
                }
            },
            { timeout: 120_000 },
        )
        .toBe(true);
    return ack;
}

/**
 * 管理画面からメタバース入場 token を取得
 * @param {import('@playwright/test').APIRequestContext} request
 */
export async function fetchAdminMetaverseToken(request) {
    const res = await request.get('/admin/enter-metaverse');
    expect(res.ok()).toBeTruthy();
    const body = await res.json();
    expect(body.token).toBeTruthy();
    return body.token;
}

/**
 * 設定モーダルを開閉し、オーバーレイが消えてから次 UI 操作へ進む
 * @param {import('@playwright/test').Page} page
 */
/**
 * ZEP 操作 UI 経由で設定シートを開く
 * @param {import('@playwright/test').Page} page
 */
export async function openZepSettings(page) {
    await expect(page.locator('#zep-ui-root')).toBeVisible();
    await clickZepLegacy(page, 'settings');
    await expect(page.locator('#settings-modal.visible')).toBeVisible();
}

/**
 * ZEP chrome からレガシー操作を起動
 * @param {import('@playwright/test').Page} page
 * @param {string} key data-zep-legacy 値
 */
export async function clickZepLegacy(page, key) {
    await page.locator(`#zep-ui-root [data-zep-legacy="${key}"]`).first().click();
}

export async function closeZepSettingsSheet(page) {
    const sheetClose = page.locator(
        '#zep-ui-root .sheet[data-sheet="settings"].on .sheet-close',
    );
    if (await sheetClose.count()) {
        await sheetClose.click();
    } else {
        await page.locator('#settings-close-btn').click();
    }
}

export async function exerciseSettingsModalSmoke(page) {
    await openZepSettings(page);
    await closeZepSettingsSheet(page);
    await expect(page.locator('#settings-modal.visible')).toHaveCount(0, { timeout: 15_000 });
}

/**
 * スタンプメニューを開く（重いワールド読込中はクリックをリトライ）
 * @param {import('@playwright/test').Page} page
 */
export async function openStampMenu(page) {
    const stampBtn = page.locator('#zep-ui-root [data-zep-legacy="stamp"]').first();
    const openMenu = page.locator('#emoji-menu.show');

    await expect(page.locator('#zep-ui-root')).toBeVisible();
    await expect(stampBtn).toBeVisible();

    await expect
        .poll(
            async () => {
                if (await openMenu.isVisible().catch(() => false)) {
                    return true;
                }
                await stampBtn.click({ timeout: 5_000 }).catch(() => {});
                return openMenu.isVisible().catch(() => false);
            },
            { timeout: 60_000, intervals: [250, 500, 1000] },
        )
        .toBe(true);
}

/** WS-9 e2e 互換 alias */
export const enableTenantE2EHarness = installTenantE2EHarness;
