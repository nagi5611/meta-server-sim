import assert from 'node:assert/strict';
import { test } from 'node:test';
import { handleJoinWorldRequest } from '../src/join-world-api.js';

function mockKv() {
    return {
        async get(key, type) {
            if (key === 'registry') {
                return {
                    metaverses: [
                        {
                            id: 'world-a',
                            name: 'A',
                            entryUrl: 'https://sim.mmh-virtual.jp/P-01/',
                            audience: 'all',
                            tenantId: 'P-01',
                        },
                    ],
                };
            }
            return type === 'json' ? { worlds: {}, series: {} } : null;
        },
        async put() {},
    };
}

test('POST /api/join-world calls prepare when catalogEntryId set', async () => {
    const prev = globalThis.fetch;
    /** @type {unknown[]} */
    const simCalls = [];
    globalThis.fetch = async (url, init) => {
        const u = String(url);
        if (u.includes('/service/lobby/prepare-tenant-avatar')) {
            simCalls.push(JSON.parse(String(init?.body || '{}')));
            return new Response(
                JSON.stringify({ error: 'catalog_entry_not_enabled' }),
                { status: 400, headers: { 'content-type': 'application/json' } },
            );
        }
        if (u.includes('/service/lobby/socket-join-token')) {
            return new Response(JSON.stringify({ ok: true, joinToken: null }), {
                status: 200,
                headers: { 'content-type': 'application/json' },
            });
        }
        return prev(url, init);
    };
    try {
        const req = new Request('https://lobby.test/api/join-world', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
                worldId: 'world-a',
                displayName: 'Tester',
                catalogEntryId: 'cc0-demo-1',
            }),
        });
        const res = await handleJoinWorldRequest(req, {
            LOBBY_SIM_ORIGIN: 'https://sim.test',
            LOBBY_SIM_SERVICE_TOKEN: 'tok',
            LOBBY_KV: mockKv(),
        });
        assert.equal(res?.status, 400);
        const data = await res.json();
        assert.equal(data.error, 'catalog_entry_not_enabled');
        assert.deepEqual(simCalls[0], { tenantId: 'P-01', catalogEntryId: 'cc0-demo-1' });
    } finally {
        globalThis.fetch = prev;
    }
});