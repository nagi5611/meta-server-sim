// public/js/tenant-vrm-avatar-loader.js — @pixiv/three-vrm + shared VRMA 4状態
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';
import { createVRMAnimationClip, VRMAnimationLoaderPlugin } from '@pixiv/three-vrm-animation';
import { normalizePlayerAnimState } from '../../lib/player-anim-state.js';
import { applyVrmFacingYawOffset } from '../../lib/tenant-avatar-facing.js';

const SHARED_VRMA_BASE = '/shared/vrm-animations';
const VRMA_STATE_FILES = {
    idle: 'idle.vrma',
    walk: 'walk.vrma',
    run: 'run.vrma',
    jump: 'jump.vrma',
};

/** @type {Promise<Map<string, import('@pixiv/three-vrm-animation').VRMAnimation>> | null} */
let sharedVrmaPromise = null;

/**
 * @returns {Promise<Map<string, import('@pixiv/three-vrm-animation').VRMAnimation>>}
 */
async function loadSharedVrmaAnimations() {
    if (!sharedVrmaPromise) {
        sharedVrmaPromise = (async () => {
            const loader = new GLTFLoader();
            loader.register((parser) => new VRMAnimationLoaderPlugin(parser));
            /** @type {Map<string, import('@pixiv/three-vrm-animation').VRMAnimation>} */
            const map = new Map();
            for (const [state, file] of Object.entries(VRMA_STATE_FILES)) {
                const gltf = await loader.loadAsync(`${SHARED_VRMA_BASE}/${file}`);
                const vrma = gltf.userData.vrmAnimations?.[0];
                if (vrma) map.set(state, vrma);
            }
            return map;
        })();
    }
    return sharedVrmaPromise;
}

/**
 * @param {string} url
 * @returns {Promise<import('@pixiv/three-vrm').VRM>}
 */
export async function loadVrmFromUrl(url) {
    const loader = new GLTFLoader();
    loader.register((parser) => new VRMLoaderPlugin(parser));
    const gltf = await loader.loadAsync(url);
    const vrm = gltf.userData.vrm;
    if (!vrm) {
        throw new Error('vrm_missing_in_gltf');
    }
    VRMUtils.removeUnnecessaryVertices(gltf.scene);
    VRMUtils.combineSkeletons(gltf.scene);
    vrm.scene.traverse((obj) => {
        obj.frustumCulled = false;
    });
    applyVrmFacingYawOffset(vrm.scene);
    return vrm;
}

/**
 * @param {import('@pixiv/three-vrm').VRM} vrm
 * @returns {Promise<THREE.AnimationMixer>}
 */
export async function attachSharedVrmaAnimations(vrm) {
    const vrmaByState = await loadSharedVrmaAnimations();
    const mixer = new THREE.AnimationMixer(vrm.scene);
    /** @type {Record<string, THREE.AnimationAction>} */
    const actions = {};
    for (const [state, vrma] of vrmaByState.entries()) {
        const clip = createVRMAnimationClip(vrma, vrm);
        actions[state] = mixer.clipAction(clip);
    }
    for (const state of Object.keys(VRMA_STATE_FILES)) {
        if (!actions[state]) {
            console.warn('[VRM] shared VRMA action missing:', state);
        }
    }
    if (actions.idle) actions.idle.play();
    mixer.userData = { actions, currentState: 'idle' };
    return mixer;
}

/**
 * @param {THREE.AnimationMixer} mixer
 * @param {string} movementState
 * @param {number} delta
 */
export function updateVrmAnimationState(mixer, movementState, delta) {
    if (!mixer?.userData?.actions) return;
    const want = normalizePlayerAnimState(movementState);
    if (mixer.userData.currentState !== want) {
        const prev = mixer.userData.actions[mixer.userData.currentState];
        const next = mixer.userData.actions[want];
        if (prev) prev.fadeOut(0.2);
        if (next) {
            next.reset().fadeIn(0.2).play();
            mixer.userData.currentState = want;
        } else if (mixer.userData.actions.idle) {
            mixer.userData.actions.idle.reset().fadeIn(0.2).play();
            mixer.userData.currentState = 'idle';
        }
    }
    mixer.update(delta);
}

/**
 * VRMA ミキサーを更新した後に VRM ヒューマノイドを進める（順序重要）
 * @param {import('@pixiv/three-vrm').VRM | null | undefined} vrm
 * @param {THREE.AnimationMixer | null | undefined} mixer
 * @param {string} movementState
 * @param {number} delta
 */
export function tickVrmLocomotion(vrm, mixer, movementState, delta) {
    if (mixer) updateVrmAnimationState(mixer, movementState, delta);
    updateVrmHumanoid(vrm, delta);
}

/**
 * @param {import('@pixiv/three-vrm').VRM | null | undefined} vrm
 * @param {number} delta
 */
export function updateVrmHumanoid(vrm, delta) {
    if (vrm) vrm.update(delta);
}