// lib/tenant-avatar-catalog-mirror.js — CC0 カタログ VRM をテナントへ 1 ファイル共有ミラー
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
    getAvatarCatalogCc0Entry,
    isAvatarCatalogEntryEnabled,
} from './platform-avatar-catalog.js';
import {
    SHARED_VRMA_ANIMATION_SOURCE,
    catalogAvatarMirrorFilename,
    ensureAvatarRegistry,
    findAvatarByCatalogEntryId,
    getTenantAvatarsDir,
    writeAvatarRegistry,
} from './tenant-avatar-registry.js';
import { guessContentType, toR2Key } from './r2/r2-keys.js';
import { isR2Enabled } from './r2/storage-backend.js';
import { putObject } from './r2/r2-s3-client.js';
import { syncLocalTenantStoreToR2 } from './tenant-r2-sync.js';

export const MAX_CATALOG_VRM_BYTES = 15 * 1024 * 1024;

/**
 * @param {import('./tenant-registry.js').TenantRecord} tenant
 * @param {string} catalogEntryId
 * @param {{ fetchImpl?: typeof fetch }} [options]
 */
export async function prepareTenantCatalogAvatar(tenant, catalogEntryId, options = {}) {
    const fetchImpl = options.fetchImpl || fetch;
    const entryId = String(catalogEntryId || '').trim();
    if (!entryId) {
        return { ok: false, status: 400, error: 'catalog_entry_id_required' };
    }
    if (!isAvatarCatalogEntryEnabled(entryId)) {
        return { ok: false, status: 404, error: 'catalog_entry_not_enabled' };
    }
    const catalogEntry = getAvatarCatalogCc0Entry(entryId);
    if (!catalogEntry || catalogEntry.license !== 'CC0') {
        return { ok: false, status: 404, error: 'catalog_entry_not_found' };
    }

    const avatarsDir = getTenantAvatarsDir(tenant.paths.TENANT_ROOT);
    fs.mkdirSync(avatarsDir, { recursive: true });
    const reg = await ensureAvatarRegistry(tenant);

    const existing = findAvatarByCatalogEntryId(reg, entryId);
    if (existing) {
        return {
            ok: true,
            tenantAvatarId: existing.id,
            filename: existing.filename,
            reused: true,
        };
    }

    const filename = catalogAvatarMirrorFilename(entryId);
    const destAbs = path.join(avatarsDir, filename);

    if (!fs.existsSync(destAbs)) {
        const res = await fetchImpl(catalogEntry.modelUrl);
        if (!res.ok) {
            return { ok: false, status: 502, error: 'catalog_model_download_failed', statusCode: res.status };
        }
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length > MAX_CATALOG_VRM_BYTES) {
            return { ok: false, status: 413, error: 'catalog_model_too_large', maxBytes: MAX_CATALOG_VRM_BYTES };
        }
        fs.writeFileSync(destAbs, buf);
        if (isR2Enabled()) {
            const rel = filename;
            const r2Key = toR2Key(tenant.id, 'avatars', rel);
            await putObject(r2Key, buf, guessContentType(rel));
        }
    } else if (isR2Enabled()) {
        await syncLocalTenantStoreToR2(tenant, 'avatars', { dryRun: false });
    }

    const entry = {
        id: crypto.randomUUID(),
        filename,
        catalogEntryId: entryId,
        animationSource: SHARED_VRMA_ANIMATION_SOURCE,
        isDefault: !reg.avatars.some((a) => a.isDefault),
        displayScale: 1,
    };
    reg.avatars.push(entry);
    reg.registryVersion = Math.trunc(Number(reg.registryVersion) || 0) + 1;
    writeAvatarRegistry(avatarsDir, reg);

    return {
        ok: true,
        tenantAvatarId: entry.id,
        filename: entry.filename,
        reused: false,
    };
}