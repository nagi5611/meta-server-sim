import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { registerPlatformAvatarCatalogAdminRoutes } from '../lib/platform-avatar-catalog-admin-routes.js';
import {
    listEnabledAvatarCatalogEntries,
    saveAvatarCatalogCc0,
    saveAvatarCatalogEnabled,
} from '../lib/platform-avatar-catalog.js';

function registerPublicAvatarCatalogRoute(app) {
    app.get('/api/lobby/avatar-catalog', (_req, res) => {
        const entries = listEnabledAvatarCatalogEntries().map((e) => ({
            id: e.id,
            name: e.name,
            thumbnailUrl: e.thumbnailUrl || null,
            license: e.license,
            description: e.description || null,
        }));
        res.json({ ok: true, entries });
    });
}

async function withIsolatedCatalogDir(fn) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), `avatar-cat-${process.pid}-`));
    const prev = process.env.AVATAR_CATALOG_DATA_DIR;
    process.env.AVATAR_CATALOG_DATA_DIR = dir;
    try {
        await fn();
    } finally {
        if (prev === undefined) delete process.env.AVATAR_CATALOG_DATA_DIR;
        else process.env.AVATAR_CATALOG_DATA_DIR = prev;
        fs.rmSync(dir, { recursive: true, force: true });
    }
}

test('GET /api/lobby/avatar-catalog returns enabled entries only', async () => {
    await withIsolatedCatalogDir(async () => {
        saveAvatarCatalogCc0({
            entries: [
                {
                    id: 'a1',
                    name: 'One',
                    modelUrl: 'https://example.com/1.vrm',
                    license: 'CC0',
                },
                {
                    id: 'a2',
                    name: 'Two',
                    modelUrl: 'https://example.com/2.vrm',
                    license: 'CC0',
                },
            ],
        });
        saveAvatarCatalogEnabled(['a2']);
        const app = express();
        app.use(express.json());
        registerPublicAvatarCatalogRoute(app);
        const server = app.listen(0);
        await new Promise((r) => server.once('listening', r));
        const port = /** @type {import('node:net').AddressInfo} */ (server.address()).port;
        const res = await fetch(`http://127.0.0.1:${port}/api/lobby/avatar-catalog`);
        const data = await res.json();
        server.close();
        assert.equal(res.status, 200);
        assert.equal(data.entries.length, 1);
        assert.equal(data.entries[0].id, 'a2');
    });
});

test('PATCH /admin/lobby/avatar-catalog/:entryId toggles enabled', async () => {
    await withIsolatedCatalogDir(async () => {
        saveAvatarCatalogCc0({
            entries: [
                {
                    id: 'toggle-me',
                    name: 'Toggle',
                    modelUrl: 'https://example.com/t.vrm',
                    license: 'CC0',
                },
            ],
        });
        saveAvatarCatalogEnabled([]);
        const app = express();
        app.use(express.json());
        const passthrough = (_req, _res, next) => next();
        registerPlatformAvatarCatalogAdminRoutes(app, [passthrough]);
        const server = app.listen(0);
        await new Promise((r) => server.once('listening', r));
        const port = /** @type {import('node:net').AddressInfo} */ (server.address()).port;
        const res = await fetch(`http://127.0.0.1:${port}/admin/lobby/avatar-catalog/toggle-me`, {
            method: 'PATCH',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ enabled: true }),
        });
        const data = await res.json();
        server.close();
        assert.equal(res.status, 200);
        assert.equal(data.enabled, true);
        assert.ok(data.enabledState.enabledIds.includes('toggle-me'));
    });
});