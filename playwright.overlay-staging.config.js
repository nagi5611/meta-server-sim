// playwright.overlay-staging.config.js — staging 127.0.0.1:3104 在室オーバーレイ検証
import dotenv from 'dotenv';
import { defineConfig } from '@playwright/test';

dotenv.config();

if (!process.env.E2E_METAVERSE_READY_MS) {
    process.env.E2E_METAVERSE_READY_MS = '300000';
}
if (!process.env.E2E_SOCKET_READY_MS) {
    process.env.E2E_SOCKET_READY_MS = '300000';
}
if (!process.env.E2E_PRESENCE_OVERLAY_READY_MS) {
    process.env.E2E_PRESENCE_OVERLAY_READY_MS = '300000';
}

const port = process.env.METASIM_STAGING_PORT || '3104';
const forwardHost = process.env.PLAYWRIGHT_FORWARD_HOST || 'staging.mmh-virtual.jp';
const baseURL = process.env.E2E_BASE_URL || `http://127.0.0.1:${port}`;
const adminPassword = process.env.ADMIN_PASSWORD || 'dev-admin-password-16';

export default defineConfig({
    testDir: './e2e',
    timeout: 900_000,
    expect: { timeout: 300_000 },
    workers: 1,
    retries: 0,
    use: {
        baseURL,
        extraHTTPHeaders: {
            'X-Forwarded-Proto': 'https',
            'X-Forwarded-Host': forwardHost,
        },
        httpCredentials: {
            username: process.env.ADMIN_USERNAME || 'admin',
            password: adminPassword,
        },
        trace: 'off',
    },
});