// e2e/helpers/tenant-metaverse-agent.mjs — AI / Cursor エージェント向けメタバース操作ヘルパー
import { expect } from '@playwright/test';
import {
    TENANT_ID,
    ADMIN_USER,
    installTenantE2EHarness,
    enableDeveloperMode,
    expectMetaverseReady,
    setGuestUsername,
    setAdminToken,
    waitForSocketConnected,
    fetchAdminMetaverseToken,
} from './tenant-metaverse.mjs';

export {
    TENANT_ID,
    ADMIN_USER,
    installTenantE2EHarness,
    enableDeveloperMode,
    waitForSocketConnected,
    fetchAdminMetaverseToken,
    setGuestUsername,
};

/**
 * 表示座標文字列を数値にパース
 * @param {string | null | undefined} text
 */
export function parsePositionDisplay(text) {
    if (!text) return null;
    const parts = text.split(',').map((s) => Number.parseFloat(s.trim()));
    if (parts.length < 3 || parts.some((n) => Number.isNaN(n))) return null;
    return { x: parts[0], y: parts[1], z: parts[2] };
}

/**
 * ゲストとしてログイン（localStorage username を事前設定）
 * @param {import('@playwright/test').Page} page
 * @param {string} [username]
 */
export async function loginAsGuest(page, username) {
    const name = username?.trim() || `Agent-${Date.now()}`;
    await setGuestUsername(page, name);
    return name;
}

/**
 * 管理 token + 表示名で管理者として入場準備
 * @param {import('@playwright/test').Page} page
 * @param {import('@playwright/test').APIRequestContext} request
 * @param {string} [displayName]
 */
export async function loginAsAdmin(page, request, displayName = ADMIN_USER) {
    const token = await fetchAdminMetaverseToken(request);
    await setAdminToken(page, token);
    await setGuestUsername(page, displayName);
    return { token, displayName };
}

/**
 * 操作方式・モーダルなどブロッキング UI を閉じる
 * @param {import('@playwright/test').Page} page
 */
/**
 * #menu-bar 内ボタンを DOM click（canvas の pointer 奪取を避ける）
 * @param {import('@playwright/test').Page} page
 * @param {string} buttonId
 */
export async function clickTenantMenuButton(page, buttonId) {
    await page.evaluate((id) => {
        const el = document.getElementById(id);
        if (!el) {
            throw new Error(`clickTenantMenuButton: missing #${id}`);
        }
        el.click();
    }, buttonId);
}

/**
 * VoiceChatManager API でスピーカー ON（UI 既定は unmute のため click すると逆に OFF になる）
 * @param {import('@playwright/test').Page} page
 */
export async function enableVoiceSpeaker(page) {
    await waitForSocketConnected(page);
    await page.evaluate(async () => {
        const vcm = window.__tenantE2E?.getVoiceChatManager?.();
        if (!vcm?.setSpeakerEnabled) {
            throw new Error('enableVoiceSpeaker: VoiceChatManager unavailable');
        }
        await vcm.setSpeakerEnabled(true);
    });
}

/**
 * VoiceChatManager API でマイク ON（送信 transport + producer）
 * @param {import('@playwright/test').Page} page
 */
export async function enableVoiceMic(page) {
    await waitForSocketConnected(page);
    await page.evaluate(async () => {
        const vcm = window.__tenantE2E?.getVoiceChatManager?.();
        if (!vcm?.setMicEnabled) {
            throw new Error('enableVoiceMic: VoiceChatManager unavailable');
        }
        await vcm.setMicEnabled(true);
    });
}

/**
 * スピーカー・マイクを順に有効化（受信を先に立ててから送信）
 * @param {import('@playwright/test').Page} page
 */
export async function joinVoiceAndUnmute(page) {
    await enableVoiceSpeaker(page);
    await enableVoiceMic(page);
}

/**
 * send / recv transport が存在し failed でないまで待つ
 * @param {import('@playwright/test').Page} page
 * @param {number} [timeoutMs]
 */
export async function waitForVoiceRecvTransport(page, timeoutMs = 90_000) {
    await expect
        .poll(
            async () => {
                const snap = await readVoiceVcDuplexSnapshot(page);
                if (snap?.error) return false;
                if (snap.recv === 'failed') return false;
                return Boolean(snap.speakerEnabled && snap.recv);
            },
            { timeout: timeoutMs, intervals: [500, 1000, 2000] },
        )
        .toBe(true);
}

/**
 * @param {import('@playwright/test').Page} page
 * @param {number} [timeoutMs]
 */
export async function waitForVoiceSendTransport(page, timeoutMs = 90_000) {
    await expect
        .poll(
            async () => {
                const snap = await readVoiceVcDuplexSnapshot(page);
                if (snap?.error) return false;
                if (snap.send === 'failed') return false;
                return Boolean(snap.micEnabled && snap.send);
            },
            { timeout: timeoutMs, intervals: [500, 1000, 2000] },
        )
        .toBe(true);
}

/** @deprecated use waitForVoiceRecvTransport */
export async function waitForVoiceTransports(page, timeoutMs = 90_000) {
    return waitForVoiceRecvTransport(page, timeoutMs);
}

/**
 * mediasoup 音声 VC がルーム参加済みになるまで待つ
 * @param {import('@playwright/test').Page} page
 * @param {number} [timeoutMs]
 */
export async function waitForVoiceRoomJoined(page, timeoutMs = 90_000) {
    await expect
        .poll(
            async () =>
                page.evaluate(() => Boolean(window.__tenantE2E?.getVoiceChatManager?.()?.isJoined)),
            { timeout: timeoutMs },
        )
        .toBe(true);
}

/**
 * 2 ピア音声 VC の duplex 状態（transport / producer / consumer）を待って取得
 * @param {import('@playwright/test').Page} page
 * @param {number} [waitMs]
 */
export async function readVoiceVcDuplexSnapshot(page) {
    return page.evaluate(() => {
        const vcm = window.__tenantE2E?.getVoiceChatManager?.();
        if (!vcm) return { error: 'no voice manager' };
        const audioProducerCount = vcm.audioProducer && !vcm.audioProducer.closed ? 1 : 0;
        return {
            joined: Boolean(vcm.isJoined),
            speakerEnabled: Boolean(vcm.isSpeakerEnabled),
            micEnabled: Boolean(vcm.isMicEnabled),
            producers: audioProducerCount || (vcm.producers?.size ?? 0),
            consumers: vcm.consumers?.size ?? 0,
            send: vcm.sendTransport?.connectionState ?? null,
            recv: vcm.recvTransport?.connectionState ?? null,
            audioProducerId: vcm.audioProducer?.id ?? null,
        };
    });
}

/**
 * @param {import('@playwright/test').Page} page
 * @param {number} [waitMs]
 */
export async function waitForVoiceVcDuplexState(page, waitMs = 120_000) {
    /** @type {Awaited<ReturnType<typeof readVoiceVcDuplexSnapshot>> | null} */
    let latest = null;
    const transportOk = (state) =>
        state === 'connected' || state === 'completed' || state === 'connecting';

    try {
        await expect
            .poll(
                async () => {
                    latest = await readVoiceVcDuplexSnapshot(page);
                    if (latest?.error) return false;
                    if (latest.send === 'failed' || latest.recv === 'failed') return false;
                    if (!latest.joined || latest.producers < 1 || latest.consumers < 1) {
                        return false;
                    }
                    const sendOk = !latest.send || transportOk(latest.send);
                    const recvOk = !latest.recv || transportOk(latest.recv);
                    return sendOk && recvOk;
                },
                { timeout: waitMs, intervals: [500, 1000, 2000] },
            )
            .toBe(true);
    } catch {
        const snap = await readVoiceVcDuplexSnapshot(page);
        return { ...snap, error: snap.error ?? 'timeout' };
    }

    return latest ?? (await readVoiceVcDuplexSnapshot(page));
}

/**
 * ビデオ VC duplex 状態を待って取得
 * @param {import('@playwright/test').Page} page
 * @param {number} [waitMs]
 */
export async function readVideoVcDuplexSnapshot(page) {
    return page.evaluate(() => {
        const vcm = window.__tenantE2E?.getVideoChatManager?.();
        if (!vcm) return { error: 'no video manager' };
        const consumers = vcm.consumers?.size ?? 0;
        const videoConsumers = [...(vcm.consumers?.values?.() ?? [])].filter(
            (entry) => entry?.videoEl || entry?.consumer?.kind === 'video',
        ).length;
        return {
            joined: Boolean(vcm.isJoined),
            producers: vcm.producers?.size ?? 0,
            consumers,
            videoConsumers,
            send: vcm.sendTransport?.connectionState ?? null,
            recv: vcm.recvTransport?.connectionState ?? null,
        };
    });
}

/**
 * @param {import('@playwright/test').Page} page
 * @param {number} [timeoutMs]
 */
export async function waitForVideoRoomJoined(page, timeoutMs = 90_000) {
    await expect
        .poll(
            async () =>
                page.evaluate(() =>
                    Boolean(window.__tenantE2E?.getVideoChatManager?.()?.isJoined),
                ),
            { timeout: timeoutMs },
        )
        .toBe(true);
}

/**
 * ビデオ VC の受信 transport と既存 producer の consume
 * @param {import('@playwright/test').Page} page
 */
export async function enableVideoRecv(page) {
    await waitForSocketConnected(page);
    await page.evaluate(async () => {
        const vcm = window.__tenantE2E?.getVideoChatManager?.();
        if (!vcm?.createRecvTransport) {
            throw new Error('enableVideoRecv: VideoChatManager unavailable');
        }
        if (!vcm.recvTransport) {
            await vcm.createRecvTransport();
        }
        const res = await vcm.emitAsync('video-vc-set-recv', { enabled: true });
        if (res?.error) {
            throw new Error(String(res.error));
        }
        const existing = res?.existingProducers ?? [];
        for (const { producerId, peerId, kind } of existing) {
            await vcm.consume(producerId, peerId, kind);
        }
    });
}

/**
 * カメラ送信開始（fake media は Playwright launch オプション前提）
 * @param {import('@playwright/test').Page} page
 */
export async function startVideoCameraE2E(page) {
    await waitForSocketConnected(page);
    await page.evaluate(async () => {
        const vcm = window.__tenantE2E?.getVideoChatManager?.();
        if (!vcm?.startCamera) {
            throw new Error('startVideoCameraE2E: VideoChatManager unavailable');
        }
        await vcm.startCamera({ width: 640, height: 360, includeAudio: false });
        if ((vcm.producers?.size ?? 0) < 1) {
            throw new Error('startVideoCameraE2E: no producers after startCamera');
        }
    });
}

/**
 * @param {import('@playwright/test').Page} page
 * @param {number} [timeoutMs]
 */
export async function waitForVideoSendTransport(page, timeoutMs = 120_000) {
    await expect
        .poll(
            async () => {
                const snap = await readVideoVcDuplexSnapshot(page);
                if (snap?.error) return false;
                if (snap.send === 'failed') return false;
                return (snap.producers ?? 0) > 0 && Boolean(snap.send);
            },
            { timeout: timeoutMs, intervals: [500, 1000, 2000] },
        )
        .toBe(true);
}

/**
 * @param {import('@playwright/test').Page} page
 * @param {number} [waitMs]
 */
export async function waitForVideoVcDuplexState(page, waitMs = 120_000) {
    /** @type {Awaited<ReturnType<typeof readVideoVcDuplexSnapshot>> | null} */
    let latest = null;
    const transportOk = (state) =>
        state === 'connected' || state === 'completed' || state === 'connecting';

    try {
        await expect
            .poll(
                async () => {
                    latest = await readVideoVcDuplexSnapshot(page);
                    if (latest?.error) return false;
                    if (latest.send === 'failed' || latest.recv === 'failed') return false;
                    if (!latest.joined || latest.producers < 1 || latest.videoConsumers < 1) {
                        return false;
                    }
                    const sendOk = !latest.send || transportOk(latest.send);
                    const recvOk = !latest.recv || transportOk(latest.recv);
                    return sendOk && recvOk;
                },
                { timeout: waitMs, intervals: [500, 1000, 2000] },
            )
            .toBe(true);
    } catch {
        const snap = await readVideoVcDuplexSnapshot(page);
        return { ...snap, error: snap.error ?? 'timeout' };
    }

    return latest ?? (await readVideoVcDuplexSnapshot(page));
}

export async function dismissBlockingModals(page) {
    const keyboardBtn = page.locator('#control-scheme-keyboard-btn');
    if (await keyboardBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
        await keyboardBtn.click();
    }


    for (const selector of [
        '#zep-ui-root .sheet[data-sheet="settings"].on .sheet-close',
        '#settings-modal.visible #settings-close-btn',
        '#help-modal.visible #help-close-btn',
        '#restart-modal.visible #restart-modal-cancel-btn',
        '#logout-modal button[data-dismiss]',
    ]) {
        const btn = page.locator(selector).first();
        if (await btn.isVisible({ timeout: 300 }).catch(() => false)) {
            await btn.click();
        }
    }

    await page.keyboard.press('Escape').catch(() => {});
}

/**
 * document 向けに KeyboardEvent を送る（CharacterController は document リスナー）
 * @param {import('@playwright/test').Page} page
 * @param {string} code
 * @param {'down' | 'up'} phase
 */
async function dispatchKeyCode(page, code, phase) {
    await page.evaluate(
        ({ keyCode, keyPhase }) => {
            const type = keyPhase === 'down' ? 'keydown' : 'keyup';
            document.dispatchEvent(
                new KeyboardEvent(type, {
                    code: keyCode,
                    bubbles: true,
                    cancelable: true,
                }),
            );
        },
        { keyCode: code, keyPhase: phase },
    );
}

/**
 * ゲームプレイ用 canvas にフォーカス
 * @param {import('@playwright/test').Page} page
 */
export async function focusGameplayCanvas(page) {
    const canvas = page.locator('#canvas');
    await expect(canvas).toBeVisible({ timeout: 30_000 });
    await page.evaluate(() => {
        const active = document.activeElement;
        if (active && active !== document.body && typeof active.blur === 'function') {
            active.blur();
        }
    });
    await canvas.click({ position: { x: 320, y: 240 }, force: true });
}

/** @type {Record<string, string>} */
const KEY_TO_MOVEMENT_AXIS = {
    KeyW: 'forward',
    KeyS: 'backward',
    KeyA: 'left',
    KeyD: 'right',
};

/**
 * 初回入力で物理サスペンドを解除（IdleControlHint / spawn suspend）
 * @param {import('@playwright/test').Page} page
 */
export async function unlockGameplayPhysics(page) {
    await focusGameplayCanvas(page);
    await dispatchKeyCode(page, 'KeyW', 'down');
    await page.waitForTimeout(80);
    await dispatchKeyCode(page, 'KeyW', 'up');

    const physicsTimeoutMs =
        Number.parseInt(process.env.E2E_PHYSICS_UNLOCK_TIMEOUT_MS || '', 10) || 10_000;

    await expect
        .poll(
            async () =>
                page.evaluate(() => {
                    const e2e = window.__tenantE2E;
                    if (typeof e2e?.isPhysicsSuspended !== 'function') return true;
                    return !e2e.isPhysicsSuspended();
                }),
            { timeout: physicsTimeoutMs },
        )
        .toBe(true);
}

/**
 * WASD 等のキー入力（canvas フォーカス後）
 * @param {import('@playwright/test').Page} page
 * @param {string[]} keys Playwright キー名（例: KeyW, KeyA）
 * @param {{ holdMs?: number }} [opts]
 */
export async function pressGameplayKeys(page, keys, opts = {}) {
    const holdMs = opts.holdMs ?? 0;
    await focusGameplayCanvas(page);
    for (const key of keys) {
        const axis = KEY_TO_MOVEMENT_AXIS[key];
        if (holdMs > 0 && axis) {
            const drove = await page
                .evaluate(
                    async ({ movementAxis, ms }) => {
                        const hold = window.__tenantE2E?.holdMovementForE2e;
                        if (!hold) return false;
                        await hold(movementAxis, ms);
                        return true;
                    },
                    { movementAxis: axis, ms: holdMs },
                )
                .catch(() => false);
            if (drove) {
                await dispatchKeyCode(page, key, 'down');
                await dispatchKeyCode(page, key, 'up');
                continue;
            }
        }
        if (holdMs > 0) {
            await dispatchKeyCode(page, key, 'down');
            await page.waitForTimeout(holdMs);
            await dispatchKeyCode(page, key, 'up');
        } else {
            await dispatchKeyCode(page, key, 'down');
            await dispatchKeyCode(page, key, 'up');
        }
    }
}

/**
 * Pointer Lock を要求（失敗時は false — headless では未対応のことが多い）
 * @param {import('@playwright/test').Page} page
 */
export async function requestPointerLockIfNeeded(page) {
    return page.evaluate(async () => {
        const canvas = document.querySelector('#canvas');
        if (!canvas) return { requested: false, locked: false, reason: 'no-canvas' };
        if (document.pointerLockElement === canvas) {
            return { requested: false, locked: true, reason: 'already-locked' };
        }
        try {
            await canvas.requestPointerLock();
            return {
                requested: true,
                locked: document.pointerLockElement === canvas,
                reason: document.pointerLockElement ? 'ok' : 'not-granted',
            };
        } catch (err) {
            return {
                requested: true,
                locked: false,
                reason: err instanceof Error ? err.message : String(err),
            };
        }
    });
}

/**
 * シーン / ネットワークのデバッグ情報
 * @param {import('@playwright/test').Page} page
 */
export async function getSceneDebugInfo(page) {
    const hudPosition = parsePositionDisplay(await page.locator('#position-display').textContent());
    const evaluated = await page.evaluate(() => {
        const e2e = window.__tenantE2E;
        const sock = e2e?.getSocket?.();
        return {
            harness: Boolean(e2e),
            worldId: e2e?.getCurrentWorldId?.() ?? null,
            position: e2e?.getLocalPosition?.() ?? null,
            physicsSuspended: e2e?.isPhysicsSuspended?.() ?? null,
            socketConnected: Boolean(sock?.connected),
            socketId: sock?.id ?? null,
            playerCountText: document.querySelector('#player-count')?.textContent?.trim() ?? '',
            worldName: document.querySelector('#world-name')?.textContent?.trim() ?? '',
            ready: document.documentElement.dataset.tenantMetaverseReady === 'true',
        };
    });
    return {
        ...evaluated,
        hudPosition,
        position: evaluated.position ?? hudPosition,
    };
}

/**
 * テナントログインゲート（表示名必須）を通過
 * @param {import('@playwright/test').Page} page
 */
export async function dismissTenantLoginGate(page) {
    const gateOpen = await page
        .evaluate(() => document.body.classList.contains('tenant-login-gate-open'))
        .catch(() => false);
    if (!gateOpen) return;

    const nameInput = page.locator('#tenant-login-display-name');
    if (await nameInput.isVisible({ timeout: 5000 }).catch(() => false)) {
        const existing = await nameInput.inputValue().catch(() => '');
        if (!existing.trim()) {
            await nameInput.fill(`E2E-${Date.now()}`, { timeout: 10_000 });
        }
    }

    const enter = page.locator('#tenant-login-enter-btn');
    if (await enter.isVisible({ timeout: 5000 }).catch(() => false)) {
        await enter.click({ timeout: 15_000, force: true }).catch(async () => {
            await page.evaluate(() => document.getElementById('tenant-login-enter-btn')?.click());
        });
    }

    await page
        .waitForFunction(
            () => !document.body.classList.contains('tenant-login-gate-open'),
            { timeout: 60_000 },
        )
        .catch(() => undefined);
}

/**
 * テナント URL へ入場し操作可能状態まで進める
 * @param {import('@playwright/test').Page} page
 * @param {{
 *   tenantId?: string;
 *   username?: string;
 *   developerMode?: boolean;
 *   unlockPhysics?: boolean;
 *   waitSocket?: boolean;
 * }} [options]
 */
/**
 * Socket を意図的に切断してからコンテキストを閉じる（強制終了だとサーバー検知が遅れる）
 * @param {import('@playwright/test').Page} page
 */
export async function leaveWorldGracefully(page) {
    await page.evaluate(() => {
        const nm = window.__tenantE2E?.getNetworkManager?.();
        nm?.disconnect?.();
    });
    await page.waitForTimeout(800);
}

export async function enterWorld(page, options = {}) {
    const tenantId = options.tenantId ?? TENANT_ID;
    const unlockPhysics = options.unlockPhysics !== false;
    const waitSocket = options.waitSocket !== false;

    await installTenantE2EHarness(page);
    if (options.developerMode) {
        await enableDeveloperMode(page);
    }

    const username = options.username
        ? await loginAsGuest(page, options.username)
        : await loginAsGuest(page);

    await page.goto(`/${tenantId}/`);
    await dismissTenantLoginGate(page);
    await expectMetaverseReady(page);
    await dismissBlockingModals(page);

    if (unlockPhysics) {
        await unlockGameplayPhysics(page);
    }
    if (waitSocket) {
        await waitForSocketConnected(page);
    }

    return { tenantId, username };
}

/**
 * ローカル座標が threshold 以上動くまで待つ
 * @param {import('@playwright/test').Page} page
 * @param {number} minDelta
 * @param {number} [timeoutMs]
 */
export async function waitForLocalMovement(page, minDelta = 0.05, timeoutMs = 20_000) {
    const start = await getSceneDebugInfo(page);
    const startPos = start.position;
    if (!startPos) {
        throw new Error('getSceneDebugInfo: position unavailable');
    }

    await expect
        .poll(
            async () => {
                const info = await getSceneDebugInfo(page);
                const pos = info.position;
                if (!pos) return 0;
                const dx = pos.x - startPos.x;
                const dz = pos.z - startPos.z;
                return Math.hypot(dx, dz);
            },
            { timeout: timeoutMs },
        )
        .toBeGreaterThan(minDelta);
}
