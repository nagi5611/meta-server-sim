// public/js/tenant-skybox-time-of-day.js — 朝・昼・夕・夜（サーバー共通 30 分サイクル）
import * as THREE from 'three';
import SceneManager from '../../../metaverse-simple/public/js/scene-manager.js';
import {
    getSkyTimeState,
    normalizeSkyTimeOfDay,
    SKY_CYCLE_MS,
} from '../../lib/sky-time-of-day.js';
import { loadClientConfigOnce } from './tenant-client-config.js';
import { toTenantUrl } from './tenant-runtime-shim.js';

export { normalizeSkyTimeOfDay };

export const SKYBOX_STORAGE_KEY = 'metaverseSkyTimeOfDay';
export const SKYBOX_MODE_KEY = 'metaverseSkyTimeOfDayMode';

/** @typedef {'morning'|'noon'|'evening'|'night'} SkyTimeOfDay */
/** @typedef {'server'|'manual'} SkyTimeMode */

/**
 * @typedef {{
 *   id: SkyTimeOfDay,
 *   label: string,
 *   zenith: number,
 *   horizon: number,
 *   midSky: number,
 *   ground: number,
 *   background: number,
 *   ambientColor: number,
 *   ambientIntensity: number,
 *   directionalColor: number,
 *   directionalIntensity: number,
 *   sun: { x: number, y: number, z: number },
 * }} SkyPreset
 */

/** @type {Record<SkyTimeOfDay, SkyPreset>} */
export const SKYBOX_PRESETS = {
    morning: {
        id: 'morning',
        label: '朝',
        zenith: 0x5ba8e8,
        horizon: 0xffd4a3,
        midSky: 0x9fd4ff,
        ground: 0x4d6644,
        background: 0x9fd4ff,
        ambientColor: 0xfff0e0,
        ambientIntensity: 0.55,
        directionalColor: 0xffe8cc,
        directionalIntensity: 0.75,
        sun: { x: 120, y: 45, z: -80 },
    },
    noon: {
        id: 'noon',
        label: '昼',
        zenith: 0x1e90ff,
        horizon: 0xf5f5f5,
        midSky: 0x9acbff,
        ground: 0x666666,
        background: 0x87ceeb,
        ambientColor: 0xffffff,
        ambientIntensity: 0.6,
        directionalColor: 0xffffff,
        directionalIntensity: 0.8,
        sun: { x: 50, y: 100, z: 50 },
    },
    evening: {
        id: 'evening',
        label: '夕',
        zenith: 0x3a4a78,
        horizon: 0xff8c42,
        midSky: 0xc978a8,
        ground: 0x3d4535,
        background: 0xc978a8,
        ambientColor: 0xffe0c8,
        ambientIntensity: 0.45,
        directionalColor: 0xffaa66,
        directionalIntensity: 0.65,
        sun: { x: -120, y: 35, z: 60 },
    },
    night: {
        id: 'night',
        label: '夜',
        zenith: 0x050818,
        horizon: 0x1a2848,
        midSky: 0x0c1428,
        ground: 0x151515,
        background: 0x0a1020,
        ambientColor: 0x8090b8,
        ambientIntensity: 0.22,
        directionalColor: 0x8899cc,
        directionalIntensity: 0.28,
        sun: { x: 40, y: 90, z: -30 },
    },
};

/** @type {number} */
let skyEpochMs = 0;
/** @type {number} */
let clockOffsetMs = 0;
/** @type {SkyTimeMode} */
let activeMode = 'server';
/** @type {SkyTimeOfDay} */
let manualPreset = 'noon';
/** @type {ReturnType<typeof setTimeout> | null} */
let phaseTimer = null;
/** @type {ReturnType<typeof setInterval> | null} */
let resyncTimer = null;

/**
 * @returns {number}
 */
function serverNowMs() {
    return Date.now() + clockOffsetMs;
}

/**
 * @returns {SkyTimeMode}
 */
function readStoredMode() {
    try {
        const q = new URLSearchParams(window.location.search).get('skyTimeOfDay');
        if (q && q !== 'server') return 'manual';
        const mode = localStorage.getItem(SKYBOX_MODE_KEY);
        return mode === 'manual' ? 'manual' : 'server';
    } catch {
        return 'server';
    }
}

/**
 * @returns {SkyTimeOfDay}
 */
function readManualPreset() {
    try {
        const q = new URLSearchParams(window.location.search).get('skyTimeOfDay');
        if (q && q !== 'server') return normalizeSkyTimeOfDay(q);
        return normalizeSkyTimeOfDay(localStorage.getItem(SKYBOX_STORAGE_KEY));
    } catch {
        return 'noon';
    }
}

/**
 * @returns {SkyTimeOfDay}
 */
export function resolveEffectiveSkyTimeOfDay() {
    if (activeMode === 'manual') return manualPreset;
    return getSkyTimeState(serverNowMs(), skyEpochMs).skyTimeOfDay;
}

/**
 * @param {SkyTimeMode} mode
 * @param {SkyTimeOfDay} [preset]
 */
function persistMode(mode, preset) {
    try {
        localStorage.setItem(SKYBOX_MODE_KEY, mode);
        if (preset) localStorage.setItem(SKYBOX_STORAGE_KEY, preset);
    } catch {
        /* ignore */
    }
}

/**
 * @param {{ serverTimeMs?: number, epochMs?: number }} skyPayload
 */
function ingestServerSkyPayload(skyPayload) {
    if (skyPayload?.serverTimeMs != null) {
        clockOffsetMs = Number(skyPayload.serverTimeMs) - Date.now();
    }
    if (skyPayload?.epochMs != null) {
        skyEpochMs = Number(skyPayload.epochMs) || 0;
    }
}

/**
 * @param {import('three').ShaderMaterial} material
 * @param {SkyPreset} preset
 */
function applySkyDomeUniforms(material, preset) {
    if (!material?.uniforms) return;
    material.uniforms.zenithColor.value.set(preset.zenith);
    material.uniforms.horizonColor.value.set(preset.horizon);
    material.uniforms.midSkyColor.value.set(preset.midSky);
    material.uniforms.groundColor.value.set(preset.ground);
}

/**
 * @param {SceneManager} sceneManager
 * @param {SkyTimeOfDay} presetId
 */
export function applySkyboxTimeOfDay(sceneManager, presetId) {
    if (!sceneManager?.scene) return;
    const preset = SKYBOX_PRESETS[normalizeSkyTimeOfDay(presetId)];
    sceneManager.scene.background = new THREE.Color(preset.background);

    const sky = sceneManager._skyDomeMesh;
    if (sky?.material) {
        applySkyDomeUniforms(sky.material, preset);
    }

    const lights = sceneManager.worldLights || [];
    for (const light of lights) {
        if (light.isAmbientLight) {
            light.color.set(preset.ambientColor);
            light.intensity = preset.ambientIntensity;
        } else if (light.isDirectionalLight) {
            light.color.set(preset.directionalColor);
            light.intensity = preset.directionalIntensity;
            light.position.set(preset.sun.x, preset.sun.y, preset.sun.z);
        }
    }
}

let addWorldLightsPatched = false;

/**
 * @param {SceneManager} sceneManager
 * @param {() => void} onPhaseMaybeChanged
 */
function scheduleServerPhaseTick(sceneManager, onPhaseMaybeChanged) {
    if (phaseTimer) clearTimeout(phaseTimer);
    if (activeMode !== 'server') return;
    const state = getSkyTimeState(serverNowMs(), skyEpochMs);
    const delay = Math.max(500, state.nextPhaseAtMs - serverNowMs() + 50);
    phaseTimer = setTimeout(() => {
        onPhaseMaybeChanged();
        scheduleServerPhaseTick(sceneManager, onPhaseMaybeChanged);
    }, delay);
}

/**
 * @param {SceneManager} sceneManager
 * @returns {Promise<{ setPreset: (id: SkyTimeOfDay) => void, getPreset: () => SkyTimeOfDay, setMode: (m: SkyTimeMode) => void }>}
 */
export async function installTenantSkyboxTimeOfDay(sceneManager) {
    if (!addWorldLightsPatched) {
        const original = SceneManager.prototype.addWorldLights;
        SceneManager.prototype.addWorldLights = function patchedAddWorldLights(lightsConfig) {
            original.call(this, lightsConfig);
            applySkyboxTimeOfDay(this, resolveEffectiveSkyTimeOfDay());
        };
        addWorldLightsPatched = true;
    }

    activeMode = readStoredMode();
    manualPreset = readManualPreset();

    try {
        const cfg = await loadClientConfigOnce();
        if (cfg?.skyTime) ingestServerSkyPayload(cfg.skyTime);
    } catch {
        try {
            const res = await fetch(toTenantUrl('/api/sky-time'), { credentials: 'include' });
            const json = await res.json();
            ingestServerSkyPayload(json);
        } catch {
            /* server clock unavailable; fall back to local Date */
        }
    }

    const select = document.getElementById('skyTimeOfDay');
    let current = resolveEffectiveSkyTimeOfDay();

    const refreshUi = () => {
        if (!select) return;
        select.value = activeMode === 'server' ? 'server' : current;
    };

    const applyCurrent = () => {
        current = resolveEffectiveSkyTimeOfDay();
        applySkyboxTimeOfDay(sceneManager, current);
        refreshUi();
    };

    const setMode = (mode) => {
        activeMode = mode === 'manual' ? 'manual' : 'server';
        persistMode(activeMode, manualPreset);
        applyCurrent();
        scheduleServerPhaseTick(sceneManager, applyCurrent);
    };

    const setPreset = (id) => {
        manualPreset = normalizeSkyTimeOfDay(id);
        activeMode = 'manual';
        persistMode('manual', manualPreset);
        current = manualPreset;
        applySkyboxTimeOfDay(sceneManager, current);
        refreshUi();
        if (phaseTimer) clearTimeout(phaseTimer);
    };

    if (select) {
        refreshUi();
        select.addEventListener('change', () => {
            const v = String(select.value || '').trim();
            if (v === 'server') {
                setMode('server');
                return;
            }
            setPreset(normalizeSkyTimeOfDay(v));
        });
    }

    applyCurrent();
    scheduleServerPhaseTick(sceneManager, applyCurrent);

    if (resyncTimer) clearInterval(resyncTimer);
    resyncTimer = setInterval(async () => {
        if (activeMode !== 'server') return;
        try {
            const res = await fetch(toTenantUrl('/api/sky-time'), { credentials: 'include' });
            const json = await res.json();
            ingestServerSkyPayload(json);
            applyCurrent();
        } catch {
            /* ignore */
        }
    }, 5 * 60 * 1000);

    const api = {
        setPreset,
        getPreset: () => resolveEffectiveSkyTimeOfDay(),
        setMode,
        getMode: () => activeMode,
        getServerState: () => getSkyTimeState(serverNowMs(), skyEpochMs),
        cycleMs: SKY_CYCLE_MS,
        presets: Object.keys(SKYBOX_PRESETS),
    };
    window.__tenantSkybox = api;
    return api;
}