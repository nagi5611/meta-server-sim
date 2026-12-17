// lib/tenant-avatar-catalog-mirror.js — mirror CC0 catalog VRM into tenant avatars/ + registry
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
    findCatalogEntryById,
    isCatalogEntryEnabled,
} from './platform-avatar-catalog.js';
import {
    ensureAvatarRegistry,
    findAvatarByCatalogEntryId,
    getTenantAvatarsDir,
    writeAvatarRegistry,
    avatarPublicPath,
    isVrmAvatarEntry,
} from './tenant-avatar-registry.js';
import { isR2StorageActive } from './r2/tenant-r2-delivery.js';
import { toR2Key, guessContentType } from './r2/r2-keys.js';
import { putObject } from './r2/r2-s3-client.js';

export const AVATAR_MIRROR_MAX_BYTES = 15 * 1024 * 1024;

/**
 * @param {string} catalogEntryId
 */
export function catalogMirrorFilename(catalogEntryId) {
    const safe = String(catalogEntryId || '')
        .trim()
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .slice(0, 80);
    return `catalog-${safe || 'entry'}.vrm`;
}

/**
 * @param {import('./tenant-registry.js').TenantRecord} tenant
 * @param {string} catalogEntryId
 * @param {{ fetchImpl?: typeof fetch }} [options]
 */
export async function prepareTenantAvatarFromCatalog(tenant, catalogEntryId, options = {}) {
    const fetchImpl = options.fetchImpl || fetch;
    const entryId = String(catalogEntryId || '').trim();
    if (!entryId) {
        return { ok: false, status: 400, error: 'catalog_entry_id_required' };
    }
    if (!isCatalogEntryEnabled(entryId)) {
        return { ok: false, status: 403, error: 'catalog_entry_not_enabled' };
    }
    const catalogEntry = findCatalogEntryById(entryId);
    if (!catalogEntry || catalogEntry.license !== 'CC0') {
        return { ok: false, status: 404, error: 'catalog_entry_not_found' };
    }

    const avatarsDir = getTenantAvatarsDir(tenant.paths.TENANT_ROOT);
    const reg = await ensureAvatarRegistry(tenant);
    const existing = findAvatarByCatalogEntryId(reg, entryId);
    if (existing) {
        const pub = avatarPublicPath(existing, tenant.id);
        if (pub) {
            return {
                ok: true,
                tenantAvatarId: existing.id,
                filename: existing.filename,
                catalogEntryId: entryId,
                reused: true,
            };
        }
    }

    const filename = catalogMirrorFilename(entryId);
    const destPath = path.join(avatarsDir, filename);
    if (!fs.existsSync(avatarsDir)) fs.mkdirSync(avatarsDir, { recursive: true });

    if (!fs.existsSync(destPath)) {
        const res = await fetchImpl(catalogEntry.modelUrl, { signal: AbortSignal.timeout(120_000) });
        if (!res.ok) {
            return { ok: false, status: 502, error: 'catalog_download_failed', statusCode: res.status };
        }
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length > AVATAR_MIRROR_MAX_BYTES) {
            return { ok: false, status: 413, error: 'catalog_file_too_large', maxBytes: AVATAR_MIRROR_MAX_BYTES };
        }
        fs.writeFileSync(destPath, buf);
        if (isR2StorageActive()) {
            const key = toR2Key(tenant.id, 'avatars', filename);
            await putObject(key, buf, guessContentType(filename));
        }
    }

    const avatarUuid = existing?.id || crypto.randomUUID();
    const entry = existing || {
        id: avatarUuid,
        filename,
        isDefault: false,
        displayScale: 1,
        catalogEntryId: entryId,
        animationSource: 'shared-vrma-v1',
        animationClips: [],
        animationMap: { idle: 0, walk: 1, run: 2, jump: 3 },
    };
    if (!existing) {
        entry.filename = filename;
        reg.avatars.push(entry);
        reg.registryVersion = Math.trunc(Number(reg.registryVersion) || 0) + 1;
        writeAvatarRegistry(avatarsDir, reg);
    }

    return {
        ok: true,
        tenantAvatarId: entry.id,
        filename: entry.filename,
        catalogEntryId: entryId,
        reused: Boolean(existing),
        format: 'vrm',
    };
}