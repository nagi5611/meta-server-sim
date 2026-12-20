// public/js/tenant-player-manager.js — テナント URL・Registry アバター互換 + VRM
import PlayerManager from '../../../metaverse-simple/public/js/player-manager.js';
import { getTenantIdFromPath } from './tenant-runtime-shim.js';
import { normalizePlayerAnimState } from '../../lib/player-anim-state.js';
import {
    attachSharedVrmaAnimations,
    loadVrmFromUrl,
    tickVrmLocomotion,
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
        /** @type {{ vrm: import('@pixiv/three-vrm').VRM, mixer: THREE.AnimationMixer } | null} */
        this._pendingRemoteVrm = null;
        /** @type {string} VRM 用（setupAvatarAnimation が null のとき親が localMovementState を更新しない） */
        this._localVrmAnimState = 'idle';
    }

    /**
     * @param {{ x: number, y: number, z: number }} position
     * @param {object} rotation
     * @param {string} [movementState]
     */
    updateLocalPlayer(position, rotation, movementState) {
        if (movementState !== undefined && this._localVrmMixer) {
            this._localVrmAnimState = normalizePlayerAnimState(movementState);
        }
        return super.updateLocalPlayer(position, rotation, movementState);
    }

    /**
     * @param {string} playerId
     * @param {{ x: number, y: number, z: number }} [position]
     * @param {object} [rotation]
     * @param {string|null} [username]
     * @param {string} [animState]
     */
    updateRemotePlayer(playerId, position, rotation, username, animState) {
        super.updateRemotePlayer(playerId, position, rotation, username, animState);
        const remote = this._remoteVrmByPlayerId.get(playerId);
        if (!remote) return;
        const remotePlayer = this.remotePlayers.get(playerId);
        const fromNet =
            animState !== undefined
                ? animState
                : remotePlayer?.userData?.networkAnimState;
        if (fromNet !== undefined && fromNet !== null) {
            remote.vrm.scene.userData.movementState = normalizePlayerAnimState(fromNet);
        }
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
     * PlayerManager と同じシグネチャ。VRM は GLTF ではなく専用ローダーを使う。
     * @param {string|null} [remoteAvatarId]
     */
    async loadAvatarModel(remoteAvatarId = null) {
        const isRemoteAvatarIdRequest =
            typeof remoteAvatarId === 'string' && remoteAvatarId.trim() !== '';

        const { url, originPath, animationMap, displayScale } = isRemoteAvatarIdRequest
            ? await this.resolveAvatarSessionUrlAndMap(remoteAvatarId.trim())
            : await this.resolveAvatarSessionUrlAndMap(null);
        const scaleMul =
            typeof displayScale === 'number' && Number.isFinite(displayScale) ? displayScale : 1;

        const isVrm =
            this._lastAvatarFormat === 'vrm' || /\.vrm($|[?#])/i.test(String(url || ''));

        if (!isVrm) {
            try {
                return await this._loadAvatarGltfOnce(url, animationMap, scaleMul);
            } catch (error) {
                if (originPath && originPath !== url) {
                    console.warn('Avatar CDN load failed, retrying same-origin:', originPath, error);
                    try {
                        return await this._loadAvatarGltfOnce(originPath, animationMap, scaleMul);
                    } catch (originErr) {
                        console.error('Error loading avatar model (origin fallback):', originErr);
                        throw originErr;
                    }
                }
                console.error('Error loading avatar model:', error);
                throw error;
            }
        }

        const loadVrm = async (loadUrl) => {
            const vrm = await loadVrmFromUrl(loadUrl);
            const mixer = await attachSharedVrmaAnimations(vrm);
            return { vrm, mixer };
        };

        try {
            const { vrm, mixer } = await loadVrm(url);
            if (isRemoteAvatarIdRequest) {
                this._pendingRemoteVrm = { vrm, mixer };
            } else {
                this._localVrm = vrm;
                this._localVrmMixer = mixer;
                this._pendingRemoteVrm = null;
            }
            return {
                scene: vrm.scene,
                animations: [],
                animationMap,
                displayScale: scaleMul,
            };
        } catch (error) {
            if (originPath && originPath !== url) {
                console.warn('VRM CDN load failed, retrying same-origin:', originPath, error);
                const { vrm, mixer } = await loadVrm(originPath);
                if (isRemoteAvatarIdRequest) {
                    this._pendingRemoteVrm = { vrm, mixer };
                } else {
                    this._localVrm = vrm;
                    this._localVrmMixer = mixer;
                    this._pendingRemoteVrm = null;
                }
                return {
                    scene: vrm.scene,
                    animations: [],
                    animationMap,
                    displayScale: scaleMul,
                };
            }
            throw error;
        }
    }

    /**
     * @param {THREE.Object3D} root
     * @param {THREE.AnimationClip[]} animations
     * @param {Record<string, number>|null|undefined} animationMap
     */
    setupAvatarAnimation(root, animations, animationMap) {
        if (this._localVrm && root === this._localVrm.scene) {
            return null;
        }
        if (this._pendingRemoteVrm && root === this._pendingRemoteVrm.vrm.scene) {
            return null;
        }
        return super.setupAvatarAnimation(root, animations, animationMap);
    }

    /**
     * @param {string} playerId
     * @param {{ x: number, y: number, z: number }} [position]
     * @param {string|null} [username]
     * @param {'idle'|'walk'|'dash'|'jump'} [animState]
     * @param {string|null} [avatarId]
     */
    async createRemotePlayer(playerId, position, username, animState, avatarId) {
        this._pendingRemoteVrm = null;
        await super.createRemotePlayer(playerId, position, username, animState, avatarId);
        if (this._pendingRemoteVrm) {
            const { vrm, mixer } = this._pendingRemoteVrm;
            this._remoteVrmByPlayerId.set(playerId, { vrm, mixer });
            const initialAnim =
                this.remotePlayers.get(playerId)?.userData?.networkAnimState || animState || 'idle';
            vrm.scene.userData.movementState = normalizePlayerAnimState(initialAnim);
            this._pendingRemoteVrm = null;
        }
    }

    /**
     * @param {string} playerId
     */
    removeRemotePlayer(playerId) {
        this._remoteVrmByPlayerId.delete(playerId);
        super.removeRemotePlayer(playerId);
    }

    /**
     * @param {number} deltaTime
     */
    updateAnimations(deltaTime) {
        super.updateAnimations(deltaTime);
        const movementState = this._localVrmMixer
            ? this._localVrmAnimState
                : typeof this.localMovementState === 'string'
                  ? normalizePlayerAnimState(this.localMovementState)
                  : normalizePlayerAnimState(this.movementState || 'idle');
        if (this._localVrm || this._localVrmMixer) {
            tickVrmLocomotion(this._localVrm, this._localVrmMixer, movementState, deltaTime);
        }
        for (const [playerId, { vrm, mixer }] of this._remoteVrmByPlayerId.entries()) {
            const remotePlayer = this.remotePlayers.get(playerId);
            const remoteState =
                remotePlayer?.userData?.networkAnimState ||
                vrm?.scene?.userData?.movementState ||
                'idle';
            tickVrmLocomotion(vrm, mixer, remoteState, deltaTime);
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