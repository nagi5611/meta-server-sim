#!/usr/bin/env node
/**
 * PR #120 owner verification: position DC evidence, reconnect, VC, lobby screenshot diff (1440×900).
 * Read-only guest P-01; no world saves.
 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import pixelmatch from 'pixelmatch';
import {
    installTenantE2EHarness,
    enterWorld,
    dismissBlockingModals,
    waitForSocketConnected,
    getSceneDebugInfo,
} from '../e2e/helpers/tenant-metaverse-agent.mjs';

const TENANT = process.env.E2E_TENANT_ID || 'P-01';
const BASE = process.env.E2E_BASE_URL || 'http://127.0.0.1:3104';
const FORWARD_HOST = process.env.PLAYWRIGHT_FORWARD_HOST || 'staging.mmh-virtual.jp';
const ART = process.env.ARTIFACT_DIR || '/opt/cursor/artifacts';
const VIEWPORT = { width: 1440, height: 900 };
const adminUser = process.env.ADMIN_USERNAME || 'admin';
const adminPass = process.env.ADMIN_PASSWORD || '';
const envLabel = process.env.PR120_ENV_LABEL || 'unknown';

fs.mkdirSync(ART, { recursive: true });
const report = { env: envLabel, base: BASE, viewport: VIEWPORT, at: new Date().toISOString(), checks: {} };

async function context(browser) {
    return browser.newContext({
        baseURL: BASE,
        viewport: VIEWPORT,
        httpCredentials: adminPass ? { username: adminUser, password: adminPass } : undefined,
        ignoreHTTPSErrors: true,
    });
}

async function newPage(ctx) {
    const page = await ctx.newPage();
    await page.setExtraHTTPHeaders({
        'X-Forwarded-Proto': 'https',
        'X-Forwarded-Host': FORWARD_HOST,
    });
    return page;
}

async function waitPositionDc(page, ms = 90_000) {
    const start = Date.now();
    let last = null;
    while (Date.now() - start < ms) {
        last = await page.evaluate(() => window.__tenantE2E?.getPositionTransportDiagnostics?.());
        if (last?.dcReady && (last?.stats?.sent ?? 0) > 0) return last;
        await page.waitForTimeout(500);
    }
    return last;
}

async function countRemoteAvatars(page) {
    return page.evaluate(() => {
        const app = window.__tenantE2E;
        const pm = app?.getPlayerManager?.() ?? app?.playerManager;
        if (pm?.remotePlayers?.size != null) return pm.remotePlayers.size;
        const n = document.querySelector('#player-count')?.textContent || '';
        const m = n.match(/(\d+)/);
        return m ? Number(m[1]) - 1 : null;
    });
}

async function captureLobbyShot(page, file) {
    await enterWorld(page, { tenantId: TENANT, username: `lobby-cap-${Date.now()}`, unlockPhysics: false });
    await dismissBlockingModals(page);
    await page.waitForTimeout(4000);
    await page.screenshot({ path: file, fullPage: false });
}

function diffPng(beforePath, afterPath, outDiff, outMeta) {
    const a = PNG.sync.read(fs.readFileSync(beforePath));
    const b = PNG.sync.read(fs.readFileSync(afterPath));
    const w = Math.min(a.width, b.width);
    const h = Math.min(a.height, b.height);
    const imgA = new PNG({ width: w, height: h });
    const imgB = new PNG({ width: w, height: h });
    PNG.bitblt(a, imgA, 0, 0, w, h, 0, 0);
    PNG.bitblt(b, imgB, 0, 0, w, h, 0, 0);
    const diff = new PNG({ width: w, height: h });
    const mismatched = pixelmatch(imgA.data, imgB.data, diff.data, w, h, { threshold: 0.1 });
    const pct = ((mismatched / (w * h)) * 100).toFixed(3);
    fs.writeFileSync(outDiff, PNG.sync.write(diff));
    const meta = { width: w, height: h, mismatchedPixels: mismatched, diffPercent: Number(pct) };
    fs.writeFileSync(outMeta, JSON.stringify(meta, null, 2));
    return meta;
}

async function main() {
    const browser = await chromium.launch({
        headless: process.env.PW_HEADED === '1' ? false : true,
    });

    const ctxA = await context(browser);
    const ctxB = await context(browser);
    const pageA = await newPage(ctxA);
    const pageB = await newPage(ctxB);
    await installTenantE2EHarness(pageA);
    await installTenantE2EHarness(pageB);

    await enterWorld(pageA, { tenantId: TENANT, username: `a-${Date.now()}`, unlockPhysics: false });
    await enterWorld(pageB, { tenantId: TENANT, username: `b-${Date.now()}`, unlockPhysics: false });
    await dismissBlockingModals(pageA);
    await dismissBlockingModals(pageB);
    await waitForSocketConnected(pageA);
    await waitForSocketConnected(pageB);

    const posA = await waitPositionDc(pageA);
    const posB = await waitPositionDc(pageB);
    report.checks.positionUdp = {
        ok: Boolean(posA?.dcReady && (posA?.stats?.sent ?? 0) > 0),
        posA,
        posB,
    };

    const remBefore = await countRemoteAvatars(pageA);
    await ctxB.close();
    await pageA.waitForTimeout(4000);
    const remAfterLeave = await countRemoteAvatars(pageA);
    const ctxB2 = await context(browser);
    const pageB2 = await newPage(ctxB2);
    await installTenantE2EHarness(pageB2);
    await enterWorld(pageB2, { tenantId: TENANT, username: `b2-${Date.now()}`, unlockPhysics: false });
    await dismissBlockingModals(pageB2);
    await pageA.waitForTimeout(3000);
    const remAfterRejoin = await countRemoteAvatars(pageA);
    report.checks.reconnectAvatars = {
        ok: remAfterLeave === 0 && remAfterRejoin === 1,
        remBefore,
        remAfterLeave,
        remAfterRejoin,
    };

    const ctxC = await context(browser);
    const ctxD = await context(browser);
    const pageC = await newPage(ctxC);
    const pageD = await newPage(ctxD);
    await installTenantE2EHarness(pageC);
    await installTenantE2EHarness(pageD);
    await enterWorld(pageC, { tenantId: TENANT, username: `vc-c-${Date.now()}`, unlockPhysics: false });
    await enterWorld(pageD, { tenantId: TENANT, username: `vc-d-${Date.now()}`, unlockPhysics: false });
    await dismissBlockingModals(pageC);
    await dismissBlockingModals(pageD);
    await pageC.locator('#speaker-btn').click();
    await pageC.locator('#mic-btn').click();
    await pageD.locator('#speaker-btn').click();
    await pageD.locator('#mic-btn').click();

    const audioState = await pageC.evaluate(async () => {
        const vcm = window.__tenantE2E?.getVoiceChatManager?.();
        const t0 = Date.now();
        while (Date.now() - t0 < 60_000) {
            if (vcm?.isJoined && (vcm.consumers?.size ?? 0) > 0) {
                return {
                    ok: true,
                    send: vcm.sendTransport?.connectionState,
                    recv: vcm.recvTransport?.connectionState,
                    consumers: vcm.consumers.size,
                };
            }
            await new Promise((r) => setTimeout(r, 400));
        }
        return { ok: false, joined: vcm?.isJoined };
    });
    report.checks.voiceVc = { ok: audioState.ok === true, audioState };

    const ctxE = await context(browser);
    const ctxF = await context(browser);
    const pageE = await newPage(ctxE);
    const pageF = await newPage(ctxF);
    await installTenantE2EHarness(pageE);
    await installTenantE2EHarness(pageF);
    await enterWorld(pageE, { tenantId: TENANT, username: `vv-e-${Date.now()}`, unlockPhysics: false });
    await enterWorld(pageF, { tenantId: TENANT, username: `vv-f-${Date.now()}`, unlockPhysics: false });
    await dismissBlockingModals(pageE);
    await dismissBlockingModals(pageF);
    await pageE.locator('#video-btn').click();
    await pageF.locator('#video-btn').click();
    const videoOk = await pageF.evaluate(async () => {
        const vcm = window.__tenantE2E?.getVideoChatManager?.();
        const t0 = Date.now();
        while (Date.now() - t0 < 60_000) {
            if ((vcm?.consumers?.size ?? 0) > 0) return { ok: true, consumers: vcm.consumers.size };
            await new Promise((r) => setTimeout(r, 400));
        }
        return { ok: false, joined: vcm?.isJoined };
    });
    report.checks.videoVc = { ok: videoOk.ok === true, videoOk };

    const afterShot = path.join(ART, `${envLabel}-lobby-after.png`);
    const ctxCap = await context(browser);
    const pageCap = await newPage(ctxCap);
    await installTenantE2EHarness(pageCap);
    await captureLobbyShot(pageCap, afterShot);
    report.checks.lobbyScreenshotAfter = { path: afterShot };

    const beforeShot = process.env.PR120_LOBBY_BEFORE_PNG;
    if (beforeShot && fs.existsSync(beforeShot)) {
        const diffPath = path.join(ART, `${envLabel}-lobby-diff.png`);
        const metaPath = path.join(ART, `${envLabel}-lobby-diff-meta.json`);
        const meta = diffPng(beforeShot, afterShot, diffPath, metaPath);
        report.checks.lobbyPixelDiff = { ok: true, before: beforeShot, diffPath, metaPath, ...meta };
    } else {
        report.checks.lobbyPixelDiff = {
            ok: false,
            skipped: true,
            reason: 'PR120_LOBBY_BEFORE_PNG missing (pre-deploy capture not available)',
        };
    }

    await browser.close();

    report.ok = Object.entries(report.checks).every(([k, v]) => {
        if (k === 'lobbyPixelDiff' && v.skipped) return true;
        return v.ok === true;
    });
    const outJson = path.join(ART, `${envLabel}-pr120-owner-verify.json`);
    fs.writeFileSync(outJson, JSON.stringify(report, null, 2));
    console.log(JSON.stringify(report, null, 2));
    process.exit(report.ok ? 0 : 1);
}

main().catch((e) => {
    console.error(e);
    process.exit(2);
});