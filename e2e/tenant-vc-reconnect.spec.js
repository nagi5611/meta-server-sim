// e2e/tenant-vc-reconnect.spec.js — Socket 再接続後の VC 再参加
import { test, expect } from '@playwright/test';
import {
    enterWorld,
    dismissBlockingModals,
    enableVoiceSpeaker,
    enableVoiceMic,
    waitForVoiceRoomJoined,
    waitForVoiceVcDuplexState,
    readVoiceVcDuplexSnapshot,
} from './helpers/tenant-metaverse-agent.mjs';

const TENANT_ID = process.env.E2E_TENANT_ID || 'P-01';

test('voice VC survives forced socket reconnect without peer/load errors', async ({ page, context }) => {
    test.setTimeout(180_000);

    await context.grantPermissions(['microphone', 'camera']);

    const consoleErrors = [];
    page.on('console', (msg) => {
        if (msg.type() !== 'error') return;
        consoleErrors.push(msg.text());
    });

    await enterWorld(page, { tenantId: TENANT_ID, unlockPhysics: false });
    await dismissBlockingModals(page);
    await waitForVoiceRoomJoined(page);

    await page.evaluate(async () => {
        const app = window.__tenantE2E?.getMetaverseApp?.();
        const nm = app?.networkManager;
        const sock = nm?.socket;
        if (!sock?.connected) {
            throw new Error('socket not connected before forced reconnect');
        }
        sock.disconnect();
        await new Promise((resolve, reject) => {
            const timeout = setTimeout(() => reject(new Error('reconnect timeout')), 60_000);
            sock.once('connect', () => {
                clearTimeout(timeout);
                resolve();
            });
        });
        await app._joinVoiceAndVideoIfReady?.();
    });

    await enableVoiceSpeaker(page);
    await enableVoiceMic(page);

    const state = await waitForVoiceVcDuplexState(page, 90_000);
    const snapshot = await readVoiceVcDuplexSnapshot(page);

    const blocked = consoleErrors.filter(
        (line) =>
            /Peer not found/i.test(line) ||
            /already loaded/i.test(line) ||
            /Failed to join room/i.test(line),
    );

    expect(blocked, blocked.join('\n')).toEqual([]);
    expect(state.error, JSON.stringify({ state, snapshot, consoleErrors })).toBeFalsy();
    expect(snapshot.joined).toBe(true);
    expect(snapshot.recv || snapshot.send).toBeTruthy();
});