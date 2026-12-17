import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    SKY_CYCLE_MS,
    SKY_PHASE_ORDER,
    getSkyTimeState,
} from '../lib/sky-time-of-day.js';

describe('sky-time-of-day', () => {
    it('cycles four phases in 30 minutes', () => {
        const epoch = 1_700_000_000_000;
        const phaseMs = SKY_CYCLE_MS / 4;
        for (let i = 0; i < 4; i++) {
            const state = getSkyTimeState(epoch + i * phaseMs + 1, epoch);
            assert.equal(state.skyTimeOfDay, SKY_PHASE_ORDER[i]);
            assert.equal(state.phaseIndex, i);
        }
        const wrapped = getSkyTimeState(epoch + SKY_CYCLE_MS + 1, epoch);
        assert.equal(wrapped.skyTimeOfDay, SKY_PHASE_ORDER[0]);
    });

    it('nextPhaseAtMs advances within one phase length', () => {
        const t0 = 5_000_000;
        const s = getSkyTimeState(t0, 0);
        assert.ok(s.nextPhaseAtMs > s.serverTimeMs);
        assert.ok(s.nextPhaseAtMs - s.serverTimeMs <= SKY_CYCLE_MS / 4);
    });
});