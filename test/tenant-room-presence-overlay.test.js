// test/tenant-room-presence-overlay.test.js
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    buildPresenceUserRows,
    formatConnectionStatusForOverlay,
    summarizeVcTransportFromRtcStats,
} from '../lib/tenant-room-presence-overlay-format.js';
import {
    formatPositionSyncTransportLabelJa,
    resolvePositionSyncTransportSnapshot,
} from '../lib/tenant-position-sync-transport.js';

describe('tenant-room-presence-overlay-format', () => {
    it('formatConnectionStatusForOverlay maps ping and reconnect', () => {
        const connected = formatConnectionStatusForOverlay(
            { pingMs: 42, noResponse: false, connecting: false, reconnecting: false },
            true,
        );
        assert.equal(connected.labelJa, '接続済み');
        assert.equal(connected.pingText, '42 ms');

        const reconnecting = formatConnectionStatusForOverlay(
            { reconnecting: true },
            false,
        );
        assert.equal(reconnecting.labelJa, '再接続中');

        const disconnected = formatConnectionStatusForOverlay(null, false);
        assert.equal(disconnected.labelJa, '切断');

        const connectedStaleReconnect = formatConnectionStatusForOverlay(
            { reconnecting: true, pingMs: 55 },
            true,
        );
        assert.equal(connectedStaleReconnect.labelJa, '接続済み');
        assert.equal(connectedStaleReconnect.pingText, '55 ms');

        const connectedNoResponseWithLast = formatConnectionStatusForOverlay(
            { noResponse: true, pingMs: null },
            true,
            { lastPingMs: 120 },
        );
        assert.equal(connectedNoResponseWithLast.labelJa, '接続済み');
        assert.equal(connectedNoResponseWithLast.pingText, '120 ms');

        const reconnectWithLast = formatConnectionStatusForOverlay(
            { reconnecting: true, pingMs: null },
            false,
            { lastPingMs: 88 },
        );
        assert.equal(reconnectWithLast.labelJa, '再接続中');
        assert.equal(reconnectWithLast.pingText, '88 ms');
    });

    it('buildPresenceUserRows marks self and sorts', () => {
        const rows = buildPresenceUserRows(
            [
                { id: 'b', username: 'Bob' },
                { id: 'a', username: 'Alice', displayName: 'アリス' },
                { id: 'me', username: 'Me' },
            ],
            'me',
        );
        assert.equal(rows[0].isSelf, true);
        assert.match(rows[0].label, /（あなた）/);
        const labels = rows.map((r) => r.label);
        assert.equal(labels.length, 3);
        assert.ok(labels.some((l) => l.includes('アリス')));
        assert.ok(labels.some((l) => l === 'Bob'));
    });

    it('summarizeVcTransportFromRtcStats reads selected pair', () => {
        const stats = new Map([
            [
                'pair-1',
                {
                    type: 'candidate-pair',
                    selected: true,
                    localCandidateId: 'loc-1',
                },
            ],
            [
                'loc-1',
                {
                    type: 'local-candidate',
                    protocol: 'udp',
                    candidateType: 'host',
                },
            ],
        ]);
        const s = summarizeVcTransportFromRtcStats(stats);
        assert.ok(s);
        assert.match(s.labelJa, /UDP/);
        assert.equal(s.protocol, 'udp');
    });
});

describe('tenant-position-sync-transport', () => {
    it('resolvePositionSyncTransportSnapshot prefers diagnostics', () => {
        const nm = {
            getPositionTransportDiagnostics: () => ({
                mode: 'datachannel',
                dcReady: true,
            }),
        };
        const snap = resolvePositionSyncTransportSnapshot(nm);
        assert.equal(snap.mode, 'udp');
        assert.equal(formatPositionSyncTransportLabelJa(snap.mode), 'UDP (DataChannel)');
    });

    it('defaults to websocket on mainline network manager', () => {
        const snap = resolvePositionSyncTransportSnapshot({});
        assert.equal(snap.mode, 'websocket');
    });
});