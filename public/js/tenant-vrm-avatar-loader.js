// public/js/tenant-vrm-avatar-loader.js — VRM + shared VRMA（metaverse-simple 非改変）
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';
import { VRMAnimationLoaderPlugin, createVRMAnimationClip } from '@pixiv/three-vrm-animation';

const SHARED_VRMA_BASE = '/tenants/_shared/vrm-animations';

/** @type {Map<string, Promise<THREE.AnimationClip[]>>} */
const sharedVrmaClipCache = new Map();

/**
 * @param {string} tenantBase e.g. `/P-01`
 */
function sharedVrmaUrl(tenantBase, name) {
    const base = tenantBase ? tenantBase.replace(/\/$/, '') : '';
    return `${base}${SHARED_VRMA_BASE}/${name}`;
}

/**
 * @param {string} url
 */
async function loadSharedVrmaClips(url) {
    if (!sharedVrmaClipCache.has(url)) {
        sharedVrmaClipCache.set(
            url,
            (async () => {
                const loader = new GLTFLoader();
                loader.register((parser) => new VRMAnimationLoaderPlugin(parser));
                const gltf = await loader.loadAsync(url);
                const vrmAnimations = gltf.userData.vrmAnimations;
                if (!Array.isArray(vrmAnimations) || !vrmAnimations.length) return [];
                return vrmAnimations.map((a) => createVRMAnimationClip(a));
            })(),
        );
    }
    return sharedVrmaClipCache.get(url);
}

/**
 * @param {THREE.Scene} scene
 * @param {string} modelUrl
 * @param {{ tenantBase?: string, animationSource?: string | null }} [opts]
 */
export async function loadTenantVrmAvatar(scene, modelUrl, opts = {}) {
    const loader = new GLTFLoader();
    loader.register((parser) => new VRMLoaderPlugin(parser));
    const gltf = await loader.loadAsync(modelUrl);
    const vrm = gltf.userData.vrm;
    if (!vrm) throw new Error('vrm_missing');
    VRMUtils.removeUnnecessaryVertices(gltf.scene);
    VRMUtils.removeUnnecessaryJoints(gltf.scene);
    vrm.scene.traverse((o) => {
        o.frustumCulled = false;
    });
    scene.add(vrm.scene);

    /** @type {THREE.AnimationClip[]} */
    let clips = [];
    const animSource = String(opts.animationSource || 'shared-vrma-v1');
    if (animSource === 'shared-vrma-v1') {
        const tenantBase = opts.tenantBase || '';
        const names = ['idle.vrma', 'walk.vrma', 'run.vrma', 'jump.vrma'];
        const loaded = await Promise.all(names.map((n) => loadSharedVrmaClips(sharedVrmaUrl(tenantBase, n)).catch(() => [])));
        clips = loaded.flat();
    }

    const mixer = new THREE.AnimationMixer(vrm.scene);
    /** @type {Record<string, THREE.AnimationAction>} */
    const actions = {};
    for (const clip of clips) {
        const action = mixer.clipAction(clip);
        actions[clip.name] = action;
    }

    return { vrm, mixer, actions, root: vrm.scene };
}

/**
 * @param {{ vrm?: { update: (t: number) => void }, mixer?: THREE.AnimationMixer }} handle
 * @param {number} delta
 */
export function updateTenantVrmAvatar(handle, delta) {
    handle?.vrm?.update?.(delta);
    handle?.mixer?.update?.(delta);
}

/**
 * @param {THREE.Scene} scene
 * @param {{ root?: THREE.Object3D, vrm?: { scene: THREE.Object3D } }} handle
 */
export function disposeTenantVrmAvatar(scene, handle) {
    const root = handle?.root || handle?.vrm?.scene;
    if (root && scene) scene.remove(root);
    handle?.mixer?.stopAllAction?.();
}