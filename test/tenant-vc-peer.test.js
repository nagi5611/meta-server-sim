// test/tenant-vc-peer.test.js
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ensureTenantVcPeer, resolveVcWorldIdForSocket } from '../lib/tenant-vc-peer.js';

describe('tenant-vc-peer', () => {
    it('resolveVcWorldIdForSocket uses socket room when valid', () => {
        const socket = /** @type {import('socket.io').Socket} */ ({
            id: 'sock-a',
            data: { currentRoom: 'lobby' },
        });
        const worldId = resolveVcWorldIdForSocket(socket, {
            getWorldRoomId: (s) => s.data.currentRoom,
            isValidWorld: (id) => id === 'lobby' || id === 'world-a',
        });
        assert.equal(worldId, 'lobby');
    });

    it('ensureTenantVcPeer creates and updates room id', () => {
        const peers = new Map();
        const peer = ensureTenantVcPeer(peers, 'sock-1', 'P-01', 'lobby');
        assert.equal(peer.roomId, 'P-01:lobby');
        assert.equal(peers.size, 1);

        const peer2 = ensureTenantVcPeer(peers, 'sock-1', 'P-01', 'world-a');
        assert.equal(peer2.roomId, 'P-01:world-a');
        assert.equal(peers.size, 1);
    });
});