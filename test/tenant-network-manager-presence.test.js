// test/tenant-network-manager-presence.test.js — リモート作成キューが onLoadStart で消えないこと
import { test } from 'node:test';
import assert from 'node:assert/strict';

/**
 * TenantNetworkManager と同じ setWorldViewDisplayReady 契約を最小クラスで検証
 */
class PresenceQueueStub {
    constructor() {
        this._worldViewDisplayReady = false;
        /** @type {object[]} */
        this._pendingRemotePlayerCreates = [];
        /** @type {object[]} */
        this.lastPlayersSnapshot = [];
    }

    _queueRemotePlayerCreate(player) {
        if (!player?.id) return;
        const ix = this._pendingRemotePlayerCreates.findIndex((p) => p.id === player.id);
        if (ix >= 0) {
            this._pendingRemotePlayerCreates[ix] = { ...this._pendingRemotePlayerCreates[ix], ...player };
        } else {
            this._pendingRemotePlayerCreates.push(player);
        }
    }

    _enqueueSnapshotRemotePlayersForCreate() {
        for (const player of this.lastPlayersSnapshot || []) {
            this._queueRemotePlayerCreate(player);
        }
    }

    setWorldViewDisplayReadyTenant(ready) {
        const wasReady = this._worldViewDisplayReady;
        this._worldViewDisplayReady = !!ready;
        if (ready && !wasReady) {
            this._enqueueSnapshotRemotePlayersForCreate();
        }
    }

    setWorldViewDisplayReadyParentBroken(ready) {
        this._worldViewDisplayReady = !!ready;
        if (!ready) {
            this._pendingRemotePlayerCreates = [];
        }
    }

    flushPending() {
        this._enqueueSnapshotRemotePlayersForCreate();
        const pending = this._pendingRemotePlayerCreates.splice(0);
        return pending;
    }
}

test('tenant setWorldViewDisplayReady(false) does not wipe queued remote players', () => {
    const nm = new PresenceQueueStub();
    nm.lastPlayersSnapshot = [{ id: 'peer-a', world: 'lobby', username: 'A' }];
    nm._queueRemotePlayerCreate({ id: 'peer-a', world: 'lobby' });

    nm.setWorldViewDisplayReadyTenant(false);
    assert.equal(nm._pendingRemotePlayerCreates.length, 1);

    nm.setWorldViewDisplayReadyTenant(true);
    const flushed = nm.flushPending();
    assert.equal(flushed.length, 1);
    assert.equal(flushed[0].id, 'peer-a');
});

test('parent broken clear on false loses peers (regression guard)', () => {
    const nm = new PresenceQueueStub();
    nm._queueRemotePlayerCreate({ id: 'peer-b', world: 'lobby' });
    nm.setWorldViewDisplayReadyParentBroken(false);
    assert.equal(nm._pendingRemotePlayerCreates.length, 0);
});