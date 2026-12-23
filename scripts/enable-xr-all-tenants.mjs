#!/usr/bin/env node
// scripts/enable-xr-all-tenants.mjs — 登録済み全テナントで xr プラグインを有効化（idempotent）

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { getTenantsDir } from '../lib/tenant-registry.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');
const DEFAULT_DB = path.join(PROJECT_ROOT, 'data', 'platform', 'tenant_plugins.db');
const XR_PLUGIN_ID = 'xr';

/**
 * @param {import('better-sqlite3').Database} db
 */
function ensureSchema(db) {
    db.exec(`
        CREATE TABLE IF NOT EXISTS tenant_plugin_enabled (
            tenant_id TEXT NOT NULL,
            plugin_id TEXT NOT NULL,
            enabled INTEGER NOT NULL DEFAULT 0,
            updated_at INTEGER NOT NULL DEFAULT (strftime('%s','now')),
            PRIMARY KEY (tenant_id, plugin_id)
        );
    `);
}

/**
 * @returns {string[]}
 */
export function listTenantIdsOnDisk() {
    const tenantsDir = getTenantsDir();
    if (!fs.existsSync(tenantsDir)) return [];
    return fs
        .readdirSync(tenantsDir, { withFileTypes: true })
        .filter((d) => d.isDirectory() && !d.name.startsWith('_'))
        .map((d) => d.name)
        .sort();
}

/**
 * @param {object} [opts]
 * @param {string} [opts.dbPath]
 * @param {string[]} [opts.tenantIds]
 * @returns {{ dbPath: string, tenantIds: string[] }}
 */
export function enableXrForAllTenants(opts = {}) {
    const dbPath = opts.dbPath ?? DEFAULT_DB;
    const tenantIds = opts.tenantIds ?? listTenantIdsOnDisk();
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    const db = new Database(dbPath);
    try {
        ensureSchema(db);
        const stmt = db.prepare(
            `INSERT INTO tenant_plugin_enabled (tenant_id, plugin_id, enabled, updated_at)
             VALUES (?, ?, 1, strftime('%s','now'))
             ON CONFLICT(tenant_id, plugin_id) DO UPDATE SET
               enabled = 1,
               updated_at = excluded.updated_at`
        );
        for (const tenantId of tenantIds) {
            stmt.run(tenantId, XR_PLUGIN_ID);
        }
        return { dbPath, tenantIds };
    } finally {
        db.close();
    }
}

const isMain =
    process.argv[1] &&
    path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
    const result = enableXrForAllTenants();
    console.log(
        `[enable-xr-all-tenants] db=${result.dbPath} count=${result.tenantIds.length} tenants=${result.tenantIds.join(', ')}`
    );
}