import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { registerLobbyStudentSqlite } from '../db/users-sqlite.js';
import { initUsersDb } from '../db/users.js';
import { registerPlatformLobbyServiceRoutes } from '../lib/platform-lobby-service-routes.js';
import { saveAvatarCatalogCc0, saveAvatarCatalogEnabled } from '../lib/platform-avatar-catalog.js';

test('PATCH /service/lobby/user-profile persists selectedCatalogEntryId', async () => {
    const tmp = path.join(os.tmpdir(), `lobby-cat-${process.pid}.db`);
    const prevDb = process.env.USERS_DB_PATH;
    const token = `test-token-${process.pid}`;
    const prevTok = process.env.LOBBY_SIM_SERVICE_TOKEN;
    const catDir = fs.mkdtempSync(path.join(os.tmpdir(), `avatar-cat-prof-${process.pid}-`));
    const prevCatDir = process.env.AVATAR_CATALOG_DATA_DIR;
    try {
        if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
        process.env.USERS_DB_PATH = tmp;
        process.env.LOBBY_SIM_SERVICE_TOKEN = token;
        process.env.AVATAR_CATALOG_DATA_DIR = catDir;
        saveAvatarCatalogCc0({
            entries: [
                {
                    id: 'test-avatar-1',
                    name: 'Test VRM',
                    modelUrl: 'https://example.com/a.vrm',
                    license: 'CC0',
                },
            ],
        });
        saveAvatarCatalogEnabled(['test-avatar-1']);
        await initUsersDb();
        const created = registerLobbyStudentSqlite('cat@example.com', 'WelcomePass8', 'Cat User');
        const app = express();
        app.use(express.json());
        registerPlatformLobbyServiceRoutes(app);
        const server = app.listen(0);
        await new Promise((r) => server.once('listening', r));
        const port = /** @type {import('node:net').AddressInfo} */ (server.address()).port;
        const userRef = `student-${created.id}`;
        const res = await fetch(`http://127.0.0.1:${port}/service/lobby/user-profile`, {
            method: 'PATCH',
            headers: {
                authorization: `Bearer ${token}`,
                'content-type': 'application/json',
            },
            body: JSON.stringify({ userRef, selectedCatalogEntryId: 'test-avatar-1' }),
        });
        const data = await res.json();
        server.close();
        assert.equal(res.status, 200);
        assert.equal(data.user.selectedCatalogEntryId, 'test-avatar-1');
    } finally {
        if (prevDb === undefined) delete process.env.USERS_DB_PATH;
        else process.env.USERS_DB_PATH = prevDb;
        if (prevTok === undefined) delete process.env.LOBBY_SIM_SERVICE_TOKEN;
        else process.env.LOBBY_SIM_SERVICE_TOKEN = prevTok;
        if (prevCatDir === undefined) delete process.env.AVATAR_CATALOG_DATA_DIR;
        else process.env.AVATAR_CATALOG_DATA_DIR = prevCatDir;
        if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
        fs.rmSync(catDir, { recursive: true, force: true });
    }
});