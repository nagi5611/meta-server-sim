// playwright.zep-preview.config.js — Vite のみ（metaverse-simple / API 不要）
import { defineConfig } from '@playwright/test';

export default defineConfig({
    testDir: './e2e',
    testMatch: /zep-ui-preview\.spec\.js/,
    timeout: 60_000,
    use: {
        baseURL: 'http://127.0.0.1:3003',
    },
    webServer: {
        command: 'npx vite --port 3003 --strictPort --host 127.0.0.1',
        url: 'http://127.0.0.1:3003/zep-ui-preview.html',
        reuseExistingServer: true,
        timeout: 30_000,
    },
});