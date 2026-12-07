#!/usr/bin/env node
/** 1440×900 ロビー before/after ピクセル差分 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import pixelmatch from 'pixelmatch';

const ART = process.env.ARTIFACT_DIR || '.';
const before = process.env.PR120_LOBBY_BEFORE_PNG;
const adminPass = process.env.ADMIN_PASSWORD || '';
const forwardHost = process.env.PLAYWRIGHT_FORWARD_HOST || 'staging.mmh-virtual.jp';
const base = process.env.E2E_BASE_URL || 'http://127.0.0.1:3104';

if (!before || !fs.existsSync(before)) {
    console.error('missing before png');
    process.exit(2);
}

const after = path.join(ART, 'staging-lobby-after.png');
const diffPng = path.join(ART, 'staging-lobby-diff.png');
const metaPath = path.join(ART, 'staging-lobby-diff-meta.json');

const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({
    baseURL: base,
    viewport: { width: 1440, height: 900 },
    httpCredentials: adminPass ? { username: 'admin', password: adminPass } : undefined,
});
const page = await ctx.newPage();
await page.setExtraHTTPHeaders({
    'X-Forwarded-Proto': 'https',
    'X-Forwarded-Host': forwardHost,
});
await page.goto('/P-01/', { waitUntil: 'domcontentloaded', timeout: 120_000 });
await page.waitForTimeout(8000);
await page.screenshot({ path: after });
await browser.close();

const a = PNG.sync.read(fs.readFileSync(before));
const b = PNG.sync.read(fs.readFileSync(after));
const w = Math.min(a.width, b.width);
const h = Math.min(a.height, b.height);
const imgA = new PNG({ width: w, height: h });
const imgB = new PNG({ width: w, height: h });
PNG.bitblt(a, imgA, 0, 0, w, h, 0, 0);
PNG.bitblt(b, imgB, 0, 0, w, h, 0, 0);
const diff = new PNG({ width: w, height: h });
const mismatched = pixelmatch(imgA.data, imgB.data, diff.data, w, h, { threshold: 0.1 });
const meta = {
    width: w,
    height: h,
    mismatchedPixels: mismatched,
    diffPercent: Number(((mismatched / (w * h)) * 100).toFixed(3)),
    before,
    after,
    diffPng,
};
fs.writeFileSync(diffPng, PNG.sync.write(diff));
fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2));
console.log(JSON.stringify(meta));