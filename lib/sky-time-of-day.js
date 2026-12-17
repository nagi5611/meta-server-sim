// lib/sky-time-of-day.js — 全インスタンス共通の 30 分スカイサイクル（朝→昼→夕→夜）

/** 1 周（4 フェーズ）のミリ秒 */
export const SKY_CYCLE_MS = 30 * 60 * 1000;

/** @typedef {'morning'|'noon'|'evening'|'night'} SkyTimeOfDay */

/** @type {SkyTimeOfDay[]} */
export const SKY_PHASE_ORDER = ['morning', 'noon', 'evening', 'night'];

const PHASE_MS = SKY_CYCLE_MS / SKY_PHASE_ORDER.length;

/**
 * 環境変数 SKY_TIME_EPOCH_MS（任意）を数値にする
 * @returns {number}
 */
export function resolveSkyTimeEpochMs() {
    const raw = String(process.env.SKY_TIME_EPOCH_MS || '').trim();
    const n = Number(raw);
    return Number.isFinite(n) ? n : 0;
}

/**
 * サーバー時刻から現在のスカイフェーズを算出
 * @param {number} [nowMs]
 * @param {number} [epochMs]
 * @returns {{
 *   skyTimeOfDay: SkyTimeOfDay,
 *   phaseIndex: number,
 *   cycleMs: number,
 *   phaseMs: number,
 *   serverTimeMs: number,
 *   epochMs: number,
 *   phaseElapsedMs: number,
 *   nextPhaseAtMs: number,
 * }}
 */
export function getSkyTimeState(nowMs = Date.now(), epochMs = 0) {
    const anchor = Number.isFinite(epochMs) ? epochMs : 0;
    const now = Number.isFinite(nowMs) ? nowMs : Date.now();
    let elapsed = (now - anchor) % SKY_CYCLE_MS;
    if (elapsed < 0) elapsed += SKY_CYCLE_MS;
    const phaseIndex = Math.min(SKY_PHASE_ORDER.length - 1, Math.floor(elapsed / PHASE_MS));
    const phaseElapsedMs = elapsed - phaseIndex * PHASE_MS;
    const skyTimeOfDay = SKY_PHASE_ORDER[phaseIndex];
    const untilNext = PHASE_MS - phaseElapsedMs;
    return {
        skyTimeOfDay,
        phaseIndex,
        cycleMs: SKY_CYCLE_MS,
        phaseMs: PHASE_MS,
        serverTimeMs: now,
        epochMs: anchor,
        phaseElapsedMs,
        nextPhaseAtMs: now + untilNext,
    };
}

/**
 * @param {unknown} value
 * @returns {SkyTimeOfDay}
 */
export function normalizeSkyTimeOfDay(value) {
    const v = String(value || '').trim();
    if (SKY_PHASE_ORDER.includes(/** @type {SkyTimeOfDay} */ (v))) {
        return /** @type {SkyTimeOfDay} */ (v);
    }
    return 'noon';
}