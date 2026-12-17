// lib/platform-avatar-catalog-admin-routes.js — admin: CC0 avatar catalog sync + enable
import {
    loadAvatarCatalogCc0,
    loadAvatarCatalogEnabled,
    saveAvatarCatalogEnabled,
    syncAvatarCatalogFromUpstream,
    findCatalogEntryById,
} from './platform-avatar-catalog.js';

/**
 * @param {import('express').Express} app
 * @param {import('express').RequestHandler[]} stack
 */
export function registerPlatformAvatarCatalogAdminRoutes(app, stack) {
    app.get('/admin/lobby/avatar-catalog', stack, (_req, res) => {
        res.json({
            catalog: loadAvatarCatalogCc0(),
            enabled: loadAvatarCatalogEnabled(),
        });
    });

    app.post('/admin/lobby/avatar-catalog/sync', stack, async (_req, res) => {
        const result = await syncAvatarCatalogFromUpstream();
        if (!result.ok) {
            return res.status(502).json({ error: 'sync_failed', ...result });
        }
        res.json({ ok: true, ...result, catalog: loadAvatarCatalogCc0() });
    });

    app.patch('/admin/lobby/avatar-catalog/:entryId', stack, (req, res) => {
        const entryId = String(req.params.entryId || '').trim();
        if (!findCatalogEntryById(entryId)) {
            return res.status(404).json({ error: 'catalog_entry_not_found' });
        }
        const enabled = req.body?.enabled;
        if (typeof enabled !== 'boolean') {
            return res.status(400).json({ error: 'enabled_boolean_required' });
        }
        const state = loadAvatarCatalogEnabled();
        const set = new Set(state.enabledIds);
        if (enabled) set.add(entryId);
        else set.delete(entryId);
        const saved = saveAvatarCatalogEnabled([...set]);
        res.json({ ok: true, entryId, enabled, enabledState: saved });
    });
}