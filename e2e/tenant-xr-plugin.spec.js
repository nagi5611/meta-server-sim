// e2e/tenant-xr-plugin.spec.js — xr (WebXR VR) テナントプラグイン
import { test, expect } from '@playwright/test';

const ADMIN_USER = process.env.ADMIN_USERNAME || 'admin';
const ADMIN_PASS = process.env.ADMIN_PASSWORD || 'dev-admin-password-16';
const TENANT_ID = process.env.E2E_TENANT_ID || 'P-01';
const PLUGIN_ID = 'xr';

test.describe('tenant plugin xr (WebXR VR)', () => {
    test.use({
        httpCredentials: { username: ADMIN_USER, password: ADMIN_PASS },
    });

    test('admin enables xr, client game module loads, pre_xr and font assets reachable', async ({
        page,
        request,
    }) => {
        const csrf = await fetchAdminCsrf(request);
        const headers = { 'X-Admin-CSRF': csrf };
        await request.post(`/admin/tenant/${TENANT_ID}/plugins/${PLUGIN_ID}/enable`, { headers });
        await request.post(`/admin/tenant/${TENANT_ID}/plugins/reload`, { headers });

        const modRes = await request.get(
            `/${TENANT_ID}/addons-client/${PLUGIN_ID}/client/game.js`
        );
        expect(modRes.ok()).toBeTruthy();

        const enabledRes = await request.get(
            `/${TENANT_ID}/api/tenants/${TENANT_ID}/addons/enabled`
        );
        expect(enabledRes.ok()).toBeTruthy();
        const enabledJson = await enabledRes.json();
        expect(enabledJson.plugins?.some((p) => p.id === PLUGIN_ID)).toBe(true);

        const fontRes = await request.get('/addons/xr/client/assets/font-msdf/Roboto-msdf.json');
        expect(fontRes.ok()).toBeTruthy();

        const preXrRes = await request.get('/pre_xr/');
        expect(preXrRes.ok()).toBeTruthy();
        const preXrHtml = await preXrRes.text();
        expect(preXrHtml).toContain('pre_xr');

        await page.goto(`/${TENANT_ID}/`);
        await expect(page.locator('#immersive-overlay-root')).toBeAttached();
    });
});

/**
 * @param {import('@playwright/test').APIRequestContext} request
 */
async function fetchAdminCsrf(request) {
    const res = await request.get('/admin/csrf-token');
    expect(res.ok()).toBeTruthy();
    const data = await res.json();
    return data.token;
}