// lib/platform-avatar-catalog-routes.js — CC0 VRM catalog (public list + sim admin)
// Lobby Worker admin: use Platform Sim admin at /admin/lobby/avatar-catalog/* (basic auth).

import {
    findCatalogEntryById,
    isCatalogEntryEnabled,
    listEnabledAvatarCatalogEntries,
    loadAvatarCatalogCc0,
    loadAvatarCatalogEnabled,
    saveAvatarCatalogEnabled,
    syncAvatarCatalogFromUpstream,
} from './platform-avatar-catalog.js';

/**
 * Public enabled catalog for lobby gallery (no upstream modelUrl requirement in response).
 */
function publicAvatarCatalogPayload() {
    const entries = listEnabledAvatarCatalogEntries().map((e) => ({
        id: e.id,
        name: e.name,
        thumbnailUrl: e.thumbnailUrl || null,
        license: e.license,
        description: e.description || null,
    }));
    const { updatedAt } = loadAvatarCatalogEnabled();
    const { syncedAt } = loadAvatarCatalogCc0();
    return { ok: true, entries, enabledUpdatedAt: updatedAt, catalogSyncedAt: syncedAt };
}

/**
 * @param {import('express').Express} app
 */
export function registerPlatformAvatarCatalogPublicRoutes(app) {
    app.get('/api/lobby/avatar-catalog', (_req, res) => {
        res.json(publicAvatarCatalogPayload());
    });
}

/**
 * @param {import('express').Express} app
 * @param {import('express').RequestHandler[]} stack
 */
export function registerPlatformAvatarCatalogAdminRoutes(app, stack) {
    app.get('/admin/lobby/avatar-catalog', stack, (_req, res) => {
        const catalog = loadAvatarCatalogCc0();
        const enabled = loadAvatarCatalogEnabled();
        res.json({
            ok: true,
            catalog,
            enabled,
            enabledEntries: listEnabledAvatarCatalogEntries(),
        });
    });

    app.post('/admin/lobby/avatar-catalog/sync', stack, async (_req, res) => {
        const result = await syncAvatarCatalogFromUpstream();
        if (!result.ok) {
            return res.status(502).json({ error: 'sync_failed', detail: result });
        }
        res.json({ ok: true, ...result, catalog: loadAvatarCatalogCc0() });
    });

    app.patch('/admin/lobby/avatar-catalog/:entryId', stack, (req, res) => {
        const entryId = String(req.params.entryId || '').trim();
        const enabled = req.body?.enabled;
        if (!entryId) return res.status(400).json({ error: 'entry_id_required' });
        if (typeof enabled !== 'boolean') {
            return res.status(400).json({ error: 'enabled_boolean_required' });
        }
        const entry = findCatalogEntryById(entryId);
        if (!entry) return res.status(404).json({ error: 'entry_not_found' });
        const state = loadAvatarCatalogEnabled();
        let ids = [...state.enabledIds];
        const has = ids.includes(entryId);
        if (enabled && !has) ids.push(entryId);
        if (!enabled && has) ids = ids.filter((x) => x !== entryId);
        const saved = saveAvatarCatalogEnabled(ids);
        res.json({
            ok: true,
            entryId,
            enabled,
            enabledIds: saved.enabledIds,
            entry: isCatalogEntryEnabled(entryId) ? entry : null,
        });
    });
}

/**
 * Service mirror of public list for lobby Worker (Bearer READ scope).
 * @param {import('express').Express} app
 * @param {import('express').RequestHandler} authRead
 */
export function registerPlatformAvatarCatalogServiceRoutes(app, authRead) {
    app.get('/service/lobby/avatar-catalog', authRead, (_req, res) => {
        res.json(publicAvatarCatalogPayload());
    });
}