// lib/platform-avatar-catalog-admin-routes.js — CC0 カタログ sync / enable
import {
    loadAvatarCatalogCc0,
    loadAvatarCatalogEnabledIds,
    setAvatarCatalogEntryEnabled,
    syncAvatarCatalogCc0FromUpstream,
} from './platform-avatar-catalog.js';

/**
 * @param {import('express').Express} app
 * @param {import('express').RequestHandler[]} stack
 */
export function registerPlatformAvatarCatalogAdminRoutes(app, stack) {
    app.get('/admin/lobby/avatar-catalog', stack, (_req, res) => {
        res.json({
            catalog: loadAvatarCatalogCc0(),
            enabledEntryIds: [...loadAvatarCatalogEnabledIds()],
        });
    });

    app.post('/admin/lobby/avatar-catalog/sync', stack, async (_req, res) => {
        try {
            const catalog = await syncAvatarCatalogCc0FromUpstream();
            res.json({ ok: true, catalog });
        } catch (e) {
            console.error('[avatar-catalog] sync:', e);
            res.status(502).json({
                error: 'avatar_catalog_sync_failed',
                message: e instanceof Error ? e.message : String(e),
            });
        }
    });

    app.patch('/admin/lobby/avatar-catalog/:entryId', stack, async (req, res) => {
        const entryId = String(req.params.entryId || '').trim();
        if (typeof req.body?.enabled !== 'boolean') {
            return res.status(400).json({ error: 'enabled_boolean_required' });
        }
        try {
            const enabledEntryIds = setAvatarCatalogEntryEnabled(entryId, {
                enabled: req.body.enabled,
            });
            res.json({ ok: true, entryId, enabled: req.body.enabled, enabledEntryIds });
        } catch (e) {
            const msg = e instanceof Error ? e.message : String(e);
            if (msg === 'unknown_entry_id' || msg === 'invalid_entry_id') {
                return res.status(404).json({ error: msg });
            }
            res.status(500).json({ error: 'avatar_catalog_enable_failed' });
        }
    });
}