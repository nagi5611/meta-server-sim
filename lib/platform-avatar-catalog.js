// lib/platform-avatar-catalog.js — CC0 VRM カタログ pin + 有効化リスト
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CC0_CATALOG_PATH = path.join(__dirname, '..', 'data', 'platform', 'avatar-catalog-cc0.json');
const ENABLED_PATH = path.join(__dirname, '..', 'data', 'platform', 'avatar-catalog-enabled.json');
const UPSTREAM_AVATARS_JSON =
    'https://raw.githubusercontent.com/ToxSam/open-source-avatars/main/data/avatars.json';

/**
 * @typedef {{
 *   id: string,
 *   name: string,
 *   description?: string,
 *   license: string,
 *   format: 'vrm',
 *   modelUrl: string,
 *   thumbnailUrl?: string,
 * }} AvatarCatalogCc0Entry
 */

/**
 * @typedef {{
 *   schemaVersion: number,
 *   syncedAt?: string,
 *   upstreamUrl?: string,
 *   entries: AvatarCatalogCc0Entry[],
 * }} AvatarCatalogCc0File
 */

/** @param {unknown} raw */
function normalizeCc0Entry(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const id = String(raw.id ?? '').trim();
    const name = String(raw.name ?? '').trim();
    const modelUrl = String(raw.modelUrl ?? '').trim();
    const license = String(raw.license ?? '').trim().toUpperCase();
    if (!id || !name || !modelUrl) return null;
    if (license !== 'CC0') return null;
    return {
        id,
        name,
        description: raw.description != null ? String(raw.description) : undefined,
        license: 'CC0',
        format: 'vrm',
        modelUrl,
        thumbnailUrl: raw.thumbnailUrl != null ? String(raw.thumbnailUrl).trim() : undefined,
    };
}

/**
 * @returns {AvatarCatalogCc0File}
 */
export function loadAvatarCatalogCc0() {
    try {
        const raw = JSON.parse(fs.readFileSync(CC0_CATALOG_PATH, 'utf8'));
        const entries = (Array.isArray(raw?.entries) ? raw.entries : [])
            .map(normalizeCc0Entry)
            .filter(Boolean);
        return {
            schemaVersion: Math.trunc(Number(raw?.schemaVersion) || 1),
            syncedAt: raw?.syncedAt != null ? String(raw.syncedAt) : undefined,
            upstreamUrl: raw?.upstreamUrl != null ? String(raw.upstreamUrl) : undefined,
            entries,
        };
    } catch {
        return { schemaVersion: 1, entries: [] };
    }
}

/**
 * @param {AvatarCatalogCc0File} file
 */
export function saveAvatarCatalogCc0(file) {
    const normalized = {
        schemaVersion: Math.trunc(Number(file?.schemaVersion) || 1),
        syncedAt: file?.syncedAt ?? new Date().toISOString(),
        upstreamUrl: file?.upstreamUrl ?? 'https://github.com/ToxSam/open-source-avatars',
        entries: (Array.isArray(file?.entries) ? file.entries : []).map(normalizeCc0Entry).filter(Boolean),
    };
    fs.mkdirSync(path.dirname(CC0_CATALOG_PATH), { recursive: true });
    fs.writeFileSync(CC0_CATALOG_PATH, `${JSON.stringify(normalized, null, 2)}\n`, 'utf8');
    return normalized;
}

/**
 * @returns {Set<string>}
 */
export function loadAvatarCatalogEnabledIds() {
    try {
        const raw = JSON.parse(fs.readFileSync(ENABLED_PATH, 'utf8'));
        const list = Array.isArray(raw?.enabledEntryIds) ? raw.enabledEntryIds : [];
        return new Set(list.map((id) => String(id || '').trim()).filter(Boolean));
    } catch {
        return new Set();
    }
}

/**
 * @param {string[]} enabledEntryIds
 */
export function saveAvatarCatalogEnabledIds(enabledEntryIds) {
    const ids = [...new Set(enabledEntryIds.map((id) => String(id || '').trim()).filter(Boolean))];
    fs.mkdirSync(path.dirname(ENABLED_PATH), { recursive: true });
    fs.writeFileSync(
        ENABLED_PATH,
        `${JSON.stringify({ enabledEntryIds: ids }, null, 2)}\n`,
        'utf8',
    );
    return ids;
}

/**
 * @param {string} entryId
 */
export function isAvatarCatalogEntryEnabled(entryId) {
    const want = String(entryId || '').trim();
    if (!want) return false;
    return loadAvatarCatalogEnabledIds().has(want);
}

/**
 * @param {string} entryId
 * @returns {AvatarCatalogCc0Entry | null}
 */
export function getAvatarCatalogCc0Entry(entryId) {
    const want = String(entryId || '').trim();
    if (!want) return null;
    const catalog = loadAvatarCatalogCc0();
    return catalog.entries.find((e) => e.id === want) || null;
}

/**
 * 有効化された CC0 エントリのみ（ロビー公開用）
 * @returns {AvatarCatalogCc0Entry[]}
 */
export function listEnabledAvatarCatalogEntries() {
    const enabled = loadAvatarCatalogEnabledIds();
    return loadAvatarCatalogCc0().entries.filter((e) => enabled.has(e.id));
}

/**
 * @param {typeof fetch} [fetchImpl]
 */
export async function syncAvatarCatalogCc0FromUpstream(fetchImpl = fetch) {
    const current = loadAvatarCatalogCc0();
    const res = await fetchImpl(UPSTREAM_AVATARS_JSON);
    if (!res.ok) {
        throw new Error(`upstream_fetch_failed:${res.status}`);
    }
    const upstream = await res.json();
    if (!Array.isArray(upstream)) {
        throw new Error('upstream_invalid_json');
    }
    /** @type {Map<string, { modelUrl: string, thumbnailUrl?: string, name: string, description?: string }>} */
    const byId = new Map();
    for (const row of upstream) {
        const id = String(row?.id ?? '').trim();
        const modelUrl = String(row?.model_file_url ?? row?.modelUrl ?? '').trim();
        if (!id || !modelUrl) continue;
        byId.set(id, {
            modelUrl,
            thumbnailUrl:
                row.thumbnail_url != null ? String(row.thumbnail_url).trim() : undefined,
            name: String(row.name ?? id).trim(),
            description: row.description != null ? String(row.description) : undefined,
        });
    }
    const entries = [];
    for (const pinned of current.entries) {
        const up = byId.get(pinned.id);
        entries.push(
            normalizeCc0Entry({
                ...pinned,
                ...(up
                    ? {
                          modelUrl: up.modelUrl,
                          thumbnailUrl: up.thumbnailUrl ?? pinned.thumbnailUrl,
                          name: up.name || pinned.name,
                          description: up.description ?? pinned.description,
                      }
                    : {}),
            }),
        );
    }
    return saveAvatarCatalogCc0({
        ...current,
        syncedAt: new Date().toISOString(),
        upstreamUrl: current.upstreamUrl || 'https://github.com/ToxSam/open-source-avatars',
        entries: entries.filter(Boolean),
    });
}

/**
 * @param {string} entryId
 * @param {{ enabled: boolean }} patch
 */
export function setAvatarCatalogEntryEnabled(entryId, patch) {
    const id = String(entryId || '').trim();
    if (!id) throw new Error('invalid_entry_id');
    if (!getAvatarCatalogCc0Entry(id)) throw new Error('unknown_entry_id');
    const set = loadAvatarCatalogEnabledIds();
    if (patch.enabled) set.add(id);
    else set.delete(id);
    return saveAvatarCatalogEnabledIds([...set]);
}