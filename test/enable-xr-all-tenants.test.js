// test/enable-xr-all-tenants.test.js
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import Database from 'better-sqlite3';
import { enableXrForAllTenants } from '../scripts/enable-xr-all-tenants.mjs';

describe('enable-xr-all-tenants', () => {
    it('upserts xr enabled for given tenant ids', () => {
        const dbPath = path.join(os.tmpdir(), `xr_all_${process.pid}_${Date.now()}.db`);
        try {
            const { tenantIds } = enableXrForAllTenants({
                dbPath,
                tenantIds: ['P-01', 'P-02'],
            });
            assert.deepEqual(tenantIds, ['P-01', 'P-02']);
            const db = new Database(dbPath, { readonly: true });
            const rows = db
                .prepare(
                    'SELECT tenant_id, enabled FROM tenant_plugin_enabled WHERE plugin_id = ? ORDER BY tenant_id'
                )
                .all('xr');
            db.close();
            assert.equal(rows.length, 2);
            assert.equal(rows[0].enabled, 1);
            assert.equal(rows[1].enabled, 1);
        } finally {
            fs.rmSync(dbPath, { force: true });
        }
    });
});