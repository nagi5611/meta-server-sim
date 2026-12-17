// public/js/tenant-skybox-time-of-day.js — 朝・昼・夕・夜のグラデーションスカイドーム
import * as THREE from 'three';
import SceneManager from '../../../metaverse-simple/public/js/scene-manager.js';

export const SKYBOX_STORAGE_KEY = 'metaverseSkyTimeOfDay';

/** @typedef {'morning'|'noon'|'evening'|'night'} SkyTimeOfDay */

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

/**
 * @param {unknown} value
 * @returns {SkyTimeOfDay}
 */
export function normalizeSkyTimeOfDay(value) {
    const v = String(value || '').trim();
    if (v in SKYBOX_PRESETS) return /** @type {SkyTimeOfDay} */ (v);
    return 'noon';
}

/**
 * @returns {SkyTimeOfDay}
 */
export function getStoredSkyTimeOfDay() {
    try {
        const q = new URLSearchParams(window.location.search).get('skyTimeOfDay');
        if (q) return normalizeSkyTimeOfDay(q);
        return normalizeSkyTimeOfDay(localStorage.getItem(SKYBOX_STORAGE_KEY));
    } catch {
        return 'noon';
    }
}

/**
 * @param {SkyTimeOfDay} presetId
 */
export function persistSkyTimeOfDay(presetId) {
    try {
        localStorage.setItem(SKYBOX_STORAGE_KEY, presetId);
    } catch {
        /* ignore */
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
 * 設定 UI とワールド再読込後の再適用
 * @param {SceneManager} sceneManager
 * @returns {{ setPreset: (id: SkyTimeOfDay) => void, getPreset: () => SkyTimeOfDay }}
 */
export function installTenantSkyboxTimeOfDay(sceneManager) {
    if (!addWorldLightsPatched) {
        const original = SceneManager.prototype.addWorldLights;
        SceneManager.prototype.addWorldLights = function patchedAddWorldLights(lightsConfig) {
            original.call(this, lightsConfig);
            applySkyboxTimeOfDay(this, getStoredSkyTimeOfDay());
        };
        addWorldLightsPatched = true;
    }

    const select = document.getElementById('skyTimeOfDay');
    let current = getStoredSkyTimeOfDay();

    const setPreset = (id) => {
        current = normalizeSkyTimeOfDay(id);
        persistSkyTimeOfDay(current);
        applySkyboxTimeOfDay(sceneManager, current);
        if (select && select.value !== current) {
            select.value = current;
        }
    };

    if (select) {
        select.value = current;
        select.addEventListener('change', () => {
            setPreset(normalizeSkyTimeOfDay(select.value));
        });
    }

    applySkyboxTimeOfDay(sceneManager, current);

    const api = {
        setPreset,
        getPreset: () => current,
        presets: Object.keys(SKYBOX_PRESETS),
    };
    window.__tenantSkybox = api;
    return api;
}