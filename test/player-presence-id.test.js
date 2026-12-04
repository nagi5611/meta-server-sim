// test/player-presence-id.test.js
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    listPresenceIdsToPrune,
    resolvePresenceId,
} from '../lib/player-presence-id.js';

describe('player-presence-id', () => {
    it('resolvePresenceId prefers client session', () => {
        assert.equal(resolvePresenceId('sess12345678', 'sock-a'), 'cs:sess12345678');
        assert.equal(resolvePresenceId(null, 'sock-b'), 'sock:sock-b');
    });

    it('listPresenceIdsToPrune returns ids missing from snapshot', () => {
        const known = new Set(['cs:a', 'cs:b', 'cs:c']);
        const snap = new Set(['cs:a', 'cs:c', 'cs:d']);
        assert.deepEqual(listPresenceIdsToPrune(known, snap).sort(), ['cs:b']);
    });
});