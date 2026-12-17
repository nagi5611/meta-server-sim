// public/js/tenant-player-manager.js — テナント URL・Registry アバター互換
import PlayerManager from '../../../metaverse-simple/public/js/player-manager.js';
import { getTenantIdFromPath, getTenantBase } from './tenant-runtime-shim.js';
import {
    disposeTenantVrmAvatar,
    loadTenantVrmAvatar,
    updateTenantVrmAvatar,
} from './tenant-vrm-avatar-loader.js';

export default class TenantPlayerManager extends PlayerManager {
    /** @type {import('./tenant-vrm-avatar-loader.js').loadTenantVrmAvatar extends (...a: any)=>Promise<infer R> ? R : never | null} */
    #localVrmHandle = null;

    /**
     * @param {number} delta
     */
    update(delta) {
        if (this.#localVrmHandle) updateTenantVrmAvatar(this.#localVrmHandle, delta);
        if (typeof super.update === 'function') super.update(delta);
    }
    /**
     * Registry API は glbPath を返す。metaverse-simple は path を期待する。
     * @param {object} j
     */
    async resolveAvatarLoadUrlsFromPayload(j) {
        const normalized = {
            ...j,
            path:
                typeof j?.path === 'string' && j.path.length > 0
                    ? j.path
                    : typeof j?.glbPath === 'string'
                      ? j.glbPath
                      : '',
            format: j?.format || (String(j?.path || j?.glbPath || '').toLowerCase().endsWith('.vrm') ? 'vrm' : 'glb'),
        };
        return super.resolveAvatarLoadUrlsFromPayload(normalized);
    }

    /**
     * VRM は GLTFLoader 経路を使わず専用ローダーへ
     * @param {string} url
     * @param {object} [meta]
     */
    async loadAvatarModel(url, meta = {}) {
        const format = meta?.format || (String(url).toLowerCase().includes('.vrm') ? 'vrm' : 'glb');
        if (format !== 'vrm') {
            return super.loadAvatarModel(url, meta);
        }
        if (this.#localVrmHandle) {
            disposeTenantVrmAvatar(this.scene, this.#localVrmHandle);
            this.#localVrmHandle = null;
        }
        const tenantBase = getTenantBase() || '';
        this.#localVrmHandle = await loadTenantVrmAvatar(this.scene, url, {
            tenantBase,
            animationSource: meta?.animationSource || 'shared-vrma-v1',
        });
        return this.#localVrmHandle.root;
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
                    const stored = localStorage.getItem(`metaverseAvatarId:${tenantId}`);
                    if (stored && stored.trim()) {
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
