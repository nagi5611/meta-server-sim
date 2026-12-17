// playwright.staging-pr120.config.js — staging 127.0.0.1:3104 PR #120 検証
import dotenv from 'dotenv';
import { defineConfig } from '@playwright/test';

dotenv.config();

const port = process.env.METASIM_STAGING_PORT || '3104';
const forwardHost = process.env.PLAYWRIGHT_FORWARD_HOST || 'staging.mmh-virtual.jp';
const baseURL = process.env.E2E_BASE_URL || `http://127.0.0.1:${port}`;
const adminPassword = process.env.ADMIN_PASSWORD || 'dev-admin-password-16';

const stagingUse = {
    baseURL,
    ignoreHTTPSErrors: true,
    viewport: { width: 1440, height: 900 },
    extraHTTPHeaders: {
        'X-Forwarded-Proto': 'https',
        'X-Forwarded-Host': forwardHost,
    },
    httpCredentials: {
        username: process.env.ADMIN_USERNAME || 'admin',
        password: adminPassword,
    },
    trace: 'retain-on-failure',
};

export default defineConfig({
    testDir: './e2e',
    timeout: 300_000,
    expect: { timeout: 90_000 },
    workers: 1,
    retries: 0,
    use: stagingUse,
    projects: [
        {
            name: 'staging-pr120',
            testMatch:
                /tenant-position-presence\.spec\.js|tenant-vc-local\.spec\.js/,
        },
        {
            name: 'staging-pr120-vc-duplex',
            testMatch: /prod-vc-duplex\.spec\.js/,
            timeout: 420_000,
            use: {
                ...stagingUse,
                permissions: ['microphone', 'camera'],
                launchOptions: {
                    args: [
                        '--use-fake-ui-for-media-stream',
                        '--use-fake-device-for-media-stream',
                    ],
                },
            },
        },
    ],
});