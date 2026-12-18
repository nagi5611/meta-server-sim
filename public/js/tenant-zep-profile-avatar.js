// public/js/tenant-zep-profile-avatar.js — lobby/catalog サムネイルを ZEP プロフィールボタンへ同期
import { getTenantIdFromPath } from './tenant-runtime-shim.js';
import { setZepProfileAvatarUrl } from './tenant-zep-ui-shell.js';

/**
 * @param {string} tenantId
 * @returns {string}
 */
function avatarLocalStorageKey(tenantId) {
    return `metaverseAvatarId:${tenantId}`;
}

/**
 * @param {string} tenantId
 * @param {string} avatarId
 * @returns {string}
 */
function thumbSessionKey(tenantId, avatarId) {
    return `zepProfileThumb:${tenantId}:${avatarId}`;
}

let lastAppliedThumb = '';
let inflight = null;

/**
 * 選択中 tenant アバターの catalog サムネイルを取得し ZEP chrome に反映する。
 * @returns {Promise<void>}
 */
export async function refreshZepProfileAvatar() {
    const tenantId = getTenantIdFromPath();
    if (!tenantId) {
        return;
    }
    const avatarId = String(localStorage.getItem(avatarLocalStorageKey(tenantId)) || '').trim();
    if (!avatarId) {
        return;
    }
    const sessionKey = thumbSessionKey(tenantId, avatarId);
    try {
        const cached = sessionStorage.getItem(sessionKey);
        if (cached) {
            applyThumb(cached);
            return;
        }
    } catch {
        /* sessionStorage 不可時は API へ */
    }

    if (inflight) {
        await inflight;
        return;
    }
    inflight = (async () => {
        const apiBase = `/${encodeURIComponent(tenantId)}/api`;
        const res = await fetch(`${apiBase}/avatar/${encodeURIComponent(avatarId)}`, {
            credentials: 'include',
        });
        if (!res.ok) {
            return;
        }
        const data = await res.json().catch(() => ({}));
        const thumb = String(data?.thumbnailUrl || '').trim();
        if (!thumb) {
            return;
        }
        try {
            sessionStorage.setItem(sessionKey, thumb);
        } catch {
            /* ignore */
        }
        applyThumb(thumb);
    })().finally(() => {
        inflight = null;
    });
    await inflight;
}

/**
 * @param {string} thumb
 */
function applyThumb(thumb) {
    if (!thumb || thumb === lastAppliedThumb) {
        return;
    }
    lastAppliedThumb = thumb;
    setZepProfileAvatarUrl(thumb);
}

/**
 * ZEP UI 起動後にプロフィールサムネイル同期を開始する。
 */
export function initZepProfileAvatarSync() {
    void refreshZepProfileAvatar();
    window.addEventListener('storage', (e) => {
        const tenantId = getTenantIdFromPath();
        if (!tenantId || e.key !== avatarLocalStorageKey(tenantId)) {
            return;
        }
        lastAppliedThumb = '';
        void refreshZepProfileAvatar();
    });
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
            void refreshZepProfileAvatar();
        }
    });
    let polls = 0;
    const poll = window.setInterval(() => {
        void refreshZepProfileAvatar();
        polls += 1;
        if (polls >= 24) {
            window.clearInterval(poll);
        }
    }, 500);
}