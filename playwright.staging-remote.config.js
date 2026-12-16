// playwright.staging-remote.config.js — 既存 sim/staging サーバーに叩く（webServer なし）
import dotenv from 'dotenv';
import { defineConfig } from '@playwright/test';

dotenv.config();

const port = process.env.METASIM_REMOTE_PORT || process.env.METASIM_STAGING_PORT || '3104';
const forwardHost =
    process.env.PLAYWRIGHT_FORWARD_HOST || 'staging.mmh-virtual.jp';
const baseURL = process.env.E2E_BASE_URL || `http://127.0.0.1:${port}`;
const adminPassword = process.env.ADMIN_PASSWORD || 'dev-admin-password-16';

export default defineConfig({
    testDir: './e2e',
    timeout: 180_000,
    expect: { timeout: 60_000 },
    retries: 1,
    use: {
        baseURL,
        ignoreHTTPSErrors: true,
        serviceWorkers: 'block',
        extraHTTPHeaders: {
            'X-Forwarded-Proto': 'https',
            'X-Forwarded-Host': forwardHost,
        },
        trace: 'on-first-retry',
        httpCredentials: {
            username: process.env.ADMIN_USERNAME || 'admin',
            password: adminPassword,
        },
    },
    projects: [
        { name: 'staging-remote', testMatch: /tenant-taiko-chart\.spec\.js/ },
        {
            name: 'staging-admin',
            testMatch: /tenant-world-edit\.spec\.js|admin-panel-layout\.spec\.js/,
        },
        {
            name: 'staging-admin-draft-mutation',
            testMatch: /tenant-world-edit-draft-mutation\.spec\.js/,
        },
        {
            name: 'staging-vc-reconnect',
            testMatch: /tenant-vc-reconnect\.spec\.js/,
            use: {
                permissions: ['microphone', 'camera'],
                launchOptions: {
                    args: [
                        '--use-fake-ui-for-media-stream',
                        '--use-fake-device-for-media-stream',
                        '--no-sandbox',
                    ],
                },
            },
        },
        {
            name: 'staging-presence',
            testMatch: /tenant-presence-chat-two-clients\.spec\.js/,
        },
    ],
});