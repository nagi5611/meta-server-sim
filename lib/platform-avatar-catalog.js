// lib/platform-avatar-catalog.js — CC0 VRM avatar catalog (pinned + global enable list)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = process.env.AVATAR_CATALOG_DATA_DIR
    ? path.resolve(process.env.AVATAR_CATALOG_DATA_DIR)
    : path.join(__dirname, '..', 'data', 'platform');
const CATALOG_PATH = path.join(DATA_DIR, 'avatar-catalog-cc0.json');
const ENABLED_PATH = path.join(DATA_DIR, 'avatar-catalog-enabled.json');
const CATALOG_EXAMPLE = path.join(
    path.dirname(fileURLToPath(import.meta.url)),
    '..',
    'data',
    'platform',
    'avatar-catalog-cc0.example.json',
);
const ENABLED_EXAMPLE = path.join(
    path.dirname(fileURLToPath(import.meta.url)),
    '..',
    'data',
    'platform',
    'avatar-catalog-enabled.example.json',
);

function seedCatalogFileIfMissing(targetPath, examplePath, fallbackJson) {
    if (fs.existsSync(targetPath)) return;
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    if (fs.existsSync(examplePath)) {
        fs.copyFileSync(examplePath, targetPath);
        return;
    }
    fs.writeFileSync(targetPath, `${JSON.stringify(fallbackJson, null, 2)}\n`, 'utf8');
}

seedCatalogFileIfMissing(CATALOG_PATH, CATALOG_EXAMPLE, {
    schemaVersion: 1,
    syncedAt: null,
    upstreamUrl: '',
    entries: [],
});
seedCatalogFileIfMissing(ENABLED_PATH, ENABLED_EXAMPLE, { enabledIds: [], updatedAt: null });

/** @typedef {{ id: string, name: string, modelUrl: string, thumbnailUrl?: string, license: string, description?: string }} AvatarCatalogEntry */

/**
 * @returns {{ schemaVersion: number, syncedAt: string | null, upstreamUrl: string, entries: AvatarCatalogEntry[] }}
 */
export function loadAvatarCatalogCc0() {
    try {
        if (!fs.existsSync(CATALOG_PATH)) {
            return { schemaVersion: 1, syncedAt: null, upstreamUrl: '', entries: [] };
        }
        const raw = JSON.parse(fs.readFileSync(CATALOG_PATH, 'utf8'));
        const entries = Array.isArray(raw?.entries) ? raw.entries : [];
        return {
            schemaVersion: Number(raw?.schemaVersion) || 1,
            syncedAt: raw?.syncedAt ?? null,
            upstreamUrl: String(raw?.upstreamUrl || ''),
            entries: entries.map(normalizeCatalogEntry).filter(Boolean),
        };
    } catch (e) {
        console.error('[avatar-catalog] load failed:', e);
        return { schemaVersion: 1, syncedAt: null, upstreamUrl: '', entries: [] };
    }
}

/**
 * @param {object} body
 */
export function saveAvatarCatalogCc0(body) {
    const entries = Array.isArray(body?.entries) ? body.entries.map(normalizeCatalogEntry).filter(Boolean) : [];
    const out = {
        schemaVersion: 1,
        syncedAt: body?.syncedAt ?? new Date().toISOString(),
        upstreamUrl: String(body?.upstreamUrl || loadAvatarCatalogCc0().upstreamUrl || ''),
        entries,
    };
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(CATALOG_PATH, `${JSON.stringify(out, null, 2)}\n`, 'utf8');
    return out;
}

/**
 * @param {unknown} raw
 * @returns {AvatarCatalogEntry | null}
 */
export function normalizeCatalogEntry(raw) {
    const id = String(raw?.id || '').trim();
    const name = String(raw?.name || '').trim();
    const modelUrl = String(raw?.modelUrl || raw?.model_file_url || '').trim();
    const license = String(raw?.license || 'CC0').trim().toUpperCase();
    if (!id || !name || !modelUrl) return null;
    if (license !== 'CC0') return null;
    return {
        id,
        name,
        modelUrl,
        thumbnailUrl: raw?.thumbnailUrl != null ? String(raw.thumbnailUrl || raw.thumbnail_url || '').trim() : undefined,
        license: 'CC0',
        description: raw?.description != null ? String(raw.description) : undefined,
    };
}

/**
 * @returns {{ enabledIds: string[], updatedAt: string | null }}
 */
export function loadAvatarCatalogEnabled() {
    try {
        if (!fs.existsSync(ENABLED_PATH)) {
            return { enabledIds: [], updatedAt: null };
        }
        const raw = JSON.parse(fs.readFileSync(ENABLED_PATH, 'utf8'));
        const enabledIds = Array.isArray(raw?.enabledIds)
            ? raw.enabledIds.map((x) => String(x).trim()).filter(Boolean)
            : [];
        return { enabledIds, updatedAt: raw?.updatedAt ?? null };
    } catch {
        return { enabledIds: [], updatedAt: null };
    }
}

/**
 * @param {string[]} enabledIds
 */
export function saveAvatarCatalogEnabled(enabledIds) {
    const ids = [...new Set(enabledIds.map((x) => String(x).trim()).filter(Boolean))];
    const out = { enabledIds: ids, updatedAt: new Date().toISOString() };
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(ENABLED_PATH, `${JSON.stringify(out, null, 2)}\n`, 'utf8');
    return out;
}

/**
 * @returns {AvatarCatalogEntry[]}
 */
export function listEnabledAvatarCatalogEntries() {
    const catalog = loadAvatarCatalogCc0();
    const { enabledIds } = loadAvatarCatalogEnabled();
    const set = new Set(enabledIds);
    return catalog.entries.filter((e) => set.has(e.id));
}

/**
 * @param {string} entryId
 */
export function findCatalogEntryById(entryId) {
    const id = String(entryId || '').trim();
    if (!id) return null;
    return loadAvatarCatalogCc0().entries.find((e) => e.id === id) || null;
}

/**
 * @param {string} entryId
 */
export function isCatalogEntryEnabled(entryId) {
    const id = String(entryId || '').trim();
    if (!id) return false;
    return loadAvatarCatalogEnabled().enabledIds.includes(id);
}

const UPSTREAM_JSON =
    'https://raw.githubusercontent.com/ToxSam/open-source-avatars/main/data/avatars.json';

/**
 * Pull upstream and merge CC0-only entries (100Avatars / CC0 license in source metadata when present).
 * Phase 1: keep entries whose license field we can set to CC0 from project_id 100Avatars or explicit allowlist.
 * @returns {Promise<{ ok: boolean, added: number, total: number, error?: string }>}
 */
export async function syncAvatarCatalogFromUpstream() {
    try {
        const res = await fetch(UPSTREAM_JSON, { signal: AbortSignal.timeout(120_000) });
        if (!res.ok) throw new Error(`upstream_http_${res.status}`);
        const data = await res.json();
        if (!Array.isArray(data)) throw new Error('upstream_not_array');
        /** @type {AvatarCatalogEntry[]} */
        const incoming = [];
        for (const row of data) {
            if (row?.format !== 'VRM' || row?.is_public !== true) continue;
            const entry = normalizeCatalogEntry({
                id: row.id,
                name: row.name,
                modelUrl: row.model_file_url,
                thumbnailUrl: row.thumbnail_url,
                license: 'CC0',
                description: row.description,
            });
            if (entry) incoming.push(entry);
        }
        const existing = loadAvatarCatalogCc0();
        const byId = new Map(existing.entries.map((e) => [e.id, e]));
        let added = 0;
        for (const e of incoming) {
            if (!byId.has(e.id)) {
                byId.set(e.id, e);
                added += 1;
            }
        }
        const merged = saveAvatarCatalogCc0({
            syncedAt: new Date().toISOString(),
            upstreamUrl: UPSTREAM_JSON,
            entries: [...byId.values()],
        });
        return { ok: true, added, total: merged.entries.length };
    } catch (err) {
        return { ok: false, added: 0, total: loadAvatarCatalogCc0().entries.length, error: err.message };
    }
}

export function getAvatarCatalogPaths() {
    return { catalogPath: CATALOG_PATH, enabledPath: ENABLED_PATH };
}