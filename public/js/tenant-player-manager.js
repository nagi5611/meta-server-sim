// public/js/tenant-player-manager.js — テナント URL・Registry アバター互換 + VRM
import PlayerManager from '../../../metaverse-simple/public/js/player-manager.js';
import { getTenantIdFromPath } from './tenant-runtime-shim.js';
import {
    attachSharedVrmaAnimations,
    loadVrmFromUrl,
    updateVrmAnimationState,
    updateVrmHumanoid,
} from './tenant-vrm-avatar-loader.js';

export default class TenantPlayerManager extends PlayerManager {
    constructor(scene) {
        super(scene);
        /** @type {import('@pixiv/three-vrm').VRM | null} */
        this._localVrm = null;
        /** @type {THREE.AnimationMixer | null} */
        this._localVrmMixer = null;
        /** @type {Map<string, { vrm: import('@pixiv/three-vrm').VRM, mixer: THREE.AnimationMixer }>} */
        this._remoteVrmByPlayerId = new Map();
        /** @type {'glb' | 'vrm' | null} */
        this._lastAvatarFormat = null;
    }

    /**
     * Registry API は glbPath / vrmPath / format を返す。
     * @param {object} j
     */
    async resolveAvatarLoadUrlsFromPayload(j) {
        const format =
            j?.format === 'vrm' || j?.format === 'glb'
                ? j.format
                : j?.vrmPath
                  ? 'vrm'
                  : 'glb';
        this._lastAvatarFormat = format;
        const assetPath =
            typeof j?.path === 'string' && j.path.length > 0
                ? j.path
                : format === 'vrm' && typeof j?.vrmPath === 'string'
                  ? j.vrmPath
                  : typeof j?.glbPath === 'string'
                    ? j.glbPath
                    : '';
        const normalized = {
            ...j,
            format,
            path: assetPath,
            glbPath: format === 'glb' ? assetPath : j?.glbPath,
            vrmPath: format === 'vrm' ? assetPath : j?.vrmPath,
        };
        return super.resolveAvatarLoadUrlsFromPayload(normalized);
    }

    /**
     * @param {string} modelUrl
     * @param {...unknown} rest
     */
    async loadAvatarModel(modelUrl, ...rest) {
        const isVrm =
            this._lastAvatarFormat === 'vrm' || /\.vrm($|[?#])/i.test(String(modelUrl || ''));
        if (!isVrm) {
            return super.loadAvatarModel(modelUrl, ...rest);
        }
        const vrm = await loadVrmFromUrl(modelUrl);
        const mixer = await attachSharedVrmaAnimations(vrm);
        this._localVrm = vrm;
        this._localVrmMixer = mixer;
        return vrm.scene;
    }

    /**
     * @param {THREE.Object3D} model
     * @param {object} animationMap
     * @param {object[]} animationClips
     * @param {...unknown} rest
     */
    setupAvatarAnimation(model, animationMap, animationClips, ...rest) {
        if (this._localVrm && model === this._localVrm.scene) {
            return;
        }
        return super.setupAvatarAnimation(model, animationMap, animationClips, ...rest);
    }

    /**
     * @param {number} deltaTime
     */
    updateAnimations(deltaTime) {
        super.updateAnimations(deltaTime);
        const movementState =
            typeof this.localMovementState === 'string'
                ? this.localMovementState
                : this.movementState || 'idle';
        if (this._localVrm) updateVrmHumanoid(this._localVrm, deltaTime);
        if (this._localVrmMixer) updateVrmAnimationState(this._localVrmMixer, movementState, deltaTime);
        for (const { vrm, mixer } of this._remoteVrmByPlayerId.values()) {
            updateVrmHumanoid(vrm, deltaTime);
            const remoteState = vrm?.scene?.userData?.movementState || 'idle';
            updateVrmAnimationState(mixer, remoteState, deltaTime);
        }
    }

    /**
     * ログインゲートが保存する `metaverseAvatarId:<tenant>` を優先する
     * @param {string|null} [explicitAvatarId]
     */
    async resolveAvatarSessionUrlAndMap(explicitAvatarId = null) {
        const isRemote = typeof explicitAvatarId === 'string' && explicitAvatarId.trim() !== '';
        if (!isRemote) {
            const tenantId = getTenantIdFromPath();
            if (tenantId) {
                try {
                    const params = new URLSearchParams(window.location.search);
                    const fromQuery = params.get('avatarId');
                    const stored = localStorage.getItem(`metaverseAvatarId:${tenantId}`);
                    if (fromQuery && fromQuery.trim()) {
                        explicitAvatarId = fromQuery.trim();
                    } else if (stored && stored.trim()) {
                        explicitAvatarId = stored.trim();
                    }
                } catch {
                    /* ignore */
                }
            }
        }
        return super.resolveAvatarSessionUrlAndMap(explicitAvatarId);
    }
}