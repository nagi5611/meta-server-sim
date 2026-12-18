// lib/tenant-api.js

import fs from 'node:fs';

import express from 'express';

import path from 'node:path';

import { tenantErrorBoundary } from './tenant-error.js';

import { getPortalLinksForRequest } from './platform-network-config.js';
import { resolveLobbyPublicUrl } from './lobby-public-url.js';

import { isPathInsideTenantRoot } from './tenant-storage-paths.js';
import { getClientStorageConfig, isR2Enabled } from './r2/storage-backend.js';
import {
    createR2StaticHandler,
    isR2StorageActive,
    signAssetPaths,
} from './r2/tenant-r2-delivery.js';
import { tenantAssetExists } from './tenant-r2-sync.js';
import { createFdsSmokeStaticHandler } from './fds-smoke-delivery.js';
import { applyTenantLocalAssetCacheHeaders } from './tenant-asset-cache-headers.js';
import { normalizeTenantAssetRequestRel } from './tenant-asset-request-rel.js';
import {
    getFdsSmokeBulkPort,
    resolveFdsSmokeBulkPublicOrigin,
} from './fds-smoke-bulk-process.js';
import { getPlannedRestartPublicState } from './platform-planned-restart.js';
import {
    ensureGuestHttpAuthForClientConfig,
    isTenantMetaverseHttpAuthorized,
} from './tenant-metaverse-http-auth.js';
import { createTenantPublicApiRateLimit } from './http-rate-limit.js';
import { tenantSecurityHeadersMiddleware } from './tenant-security-headers.js';
import { getSkyTimeState, resolveSkyTimeEpochMs } from './sky-time-of-day.js';
import { attachTenantPluginHttpDispatcher } from './tenant-plugin-http-registry.js';
import { mountTenantEsmDeps, TENANT_ESM_DEPS_MOUNT } from './tenant-esm-deps.js';
import {
    getLegacyAddonsEnabledMap,
    getPublicTenantAddonsEnabled,
    registerTenantPluginLazyMiddleware,
} from './tenant-plugin-runtime.js';
import { findPluginForTenant } from './tenant-plugin-catalog.js';
import { isTenantPluginEnabled } from '../db/tenant-plugins-registry.js';
import { registerTenantUserAuthRoutes } from './tenant-user-auth-routes.js';
import { isChartFeaturesEnabled } from './tenant-charts.js';
import { registerTenantChartPublicRoutes } from './tenant-chart-routes.js';
import { moderateDisplayNameForJoin } from './display-name-moderation-policy.js';
import { verifyLobbyDisplayNameJoinToken } from './lobby-display-name-join-token.js';
import {
    avatarPublicGlbPath,
    avatarPublicPath,
    avatarEntryFormat,
    ensureAvatarRegistry,
    findAvatarById,
    getTenantAvatarsDir,
    hasCompleteAnimationMap,
    resolveAvatarId,
} from './tenant-avatar-registry.js';
import { catalogThumbnailUrlForAvatarEntry } from './tenant-avatar-thumbnail.js';



const DEFAULT_ROOM = 'lobby';



/**

 * tenant 配下の静的ファイルを配信するミドルウェア

 * @param {import('./tenant-registry.js').TenantRecord} tenant

 * @param {string} baseDir

 * @param {string} urlPrefix 例: '/models'

 */

function createTenantStaticHandler(tenant, baseDir, urlPrefix) {

    return tenantErrorBoundary((req, res, next) => {

        const rel = normalizeTenantAssetRequestRel(req.path);

        if (rel === null) {

            return res.status(403).json({ error: 'forbidden_path' });

        }

        if (!rel) {

            return res.status(404).end();

        }

        const filePath = path.join(baseDir, rel);

        if (!isPathInsideTenantRoot(tenant.paths.TENANT_ROOT, filePath)) {

            return res.status(403).json({ error: 'forbidden_path' });

        }

        if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {

            return res.status(404).end();

        }

        applyTenantLocalAssetCacheHeaders(res, filePath, rel);
        res.sendFile(filePath, { etag: true, lastModified: true });

    });

}



/**

 * テナント静的配信ハンドラを作成する（ローカル / R2）

 * @param {import('./tenant-registry.js').TenantRecord} tenant

 * @param {string} baseDir

 * @param {string} store

 */

function createTenantAssetHandler(tenant, baseDir, store) {

    if (isR2StorageActive()) {

        return tenantErrorBoundary(createR2StaticHandler(tenant, store));

    }

    const urlPrefix = `/${store}`;

    return createTenantStaticHandler(tenant, baseDir, urlPrefix);

}



/**

 * tenant 配下の worlds.json を読む

 * @param {import('./tenant-registry.js').TenantRecord} tenant

 * @returns {Record<string, unknown> | null}

 */

export function readTenantWorlds(tenant) {

    const worldsPath = tenant.paths.WORLDS_PATH;

    if (!fs.existsSync(worldsPath)) return null;

    try {

        const raw = fs.readFileSync(worldsPath, 'utf8');

        const data = JSON.parse(raw);

        if (data && typeof data === 'object') return data;

        return null;

    } catch (e) {

        console.error(`[tenant:${tenant.id}] read worlds failed:`, e);

        return null;

    }

}



/**

 * tenant 用 Express ルーター（req.tenant 必須）

 * @param {string} staticDir

 * @returns {import('express').Router}

 */

export function createTenantRouter(staticDir) {

    const router = express.Router();

    attachTenantPluginHttpDispatcher(router);
    mountTenantEsmDeps(router, TENANT_ESM_DEPS_MOUNT);
    registerTenantPluginLazyMiddleware(router);
    registerTenantUserAuthRoutes(router);
    registerTenantChartPublicRoutes(router);

    router.use(tenantSecurityHeadersMiddleware);

    const tenantPublicApiRateLimit = createTenantPublicApiRateLimit();
    router.use((req, res, next) => {
        const p = String(req.path || '');
        if (!p.startsWith('/api') && p !== '/api') return next();
        return tenantPublicApiRateLimit(req, res, next);
    });



    router.get(
        '/tenant-asset-cache-sw.js',
        tenantErrorBoundary((_req, res) => {
            const swPath = path.join(process.cwd(), 'public', 'tenant-asset-cache-sw.js');
            if (!fs.existsSync(swPath)) {
                return res.status(404).type('text/plain').send('not found');
            }
            res.type('application/javascript');
            res.setHeader('Cache-Control', 'no-cache');
            return res.sendFile(swPath);
        }),
    );

    router.get(

        '/api/health',

        tenantErrorBoundary((_req, res) => {

            res.json({

                ok: true,

                tenantId: _req.tenant.id,

                service: 'metaverse-simulation-tenant',

            });

        })

    );



    router.get(

        '/api/worlds',

        tenantErrorBoundary((req, res) => {

            const worlds = readTenantWorlds(req.tenant);

            if (!worlds) {

                return res.status(500).json({ error: 'worlds_unavailable', tenantId: req.tenant.id });

            }

            // metaverse-simple クライアント互換: ワールド定義をそのまま返す

            res.json(worlds);

        })

    );



    router.get(

        '/api/client-config',

        tenantErrorBoundary((req, res) => {

            res.setHeader('Cache-Control', 'private, no-store, max-age=0');

            const tenantId = req.tenant.id;

            const storageCfg = getClientStorageConfig(tenantId);
            const bulkPort = getFdsSmokeBulkPort();
            const bulkOrigin = resolveFdsSmokeBulkPublicOrigin(req, bulkPort);

            const httpAuthToken = ensureGuestHttpAuthForClientConfig(req, res);

            res.json({

                service: 'metaverse-simulation-tenant',

                tenantId,

                socketPath: `/${tenantId}/socket.io`,

                defaultRoom: DEFAULT_ROOM,

                portalLinks: getPortalLinksForRequest(req),

                lobbyPublicUrl: resolveLobbyPublicUrl(),

                chartFeaturesEnabled: isChartFeaturesEnabled(req.tenant),

                storageBackend: storageCfg.storageBackend,

                assetModels: storageCfg.assetModels,

                worldLoadConcurrency: 24,

                httpAuthToken: httpAuthToken || null,

                fdsSmokeBulk: bulkOrigin
                    ? { enabled: true, origin: bulkOrigin }
                    : { enabled: false },

                plannedRestart: getPlannedRestartPublicState(),

                skyTime: getSkyTimeState(Date.now(), resolveSkyTimeEpochMs()),

            });

        })

    );

    router.get(
        '/api/sky-time',
        tenantErrorBoundary((req, res) => {
            res.setHeader('Cache-Control', 'private, no-store, max-age=0');
            res.json(getSkyTimeState(Date.now(), resolveSkyTimeEpochMs()));
        }),
    );

    router.get(

        '/api/lobby-display-join',

        tenantErrorBoundary((req, res) => {

            res.setHeader('Cache-Control', 'private, no-store, max-age=0');

            const ljdn = String(req.query?.ljdn || '').trim();

            if (!ljdn) {

                return res.status(400).json({ error: 'ljdn_required' });

            }

            const verified = verifyLobbyDisplayNameJoinToken(ljdn);

            if (!verified.ok) {

                return res.status(400).json({ error: verified.code });

            }

            return res.json({ ok: true, displayName: verified.displayName });

        })

    );

    router.get(

        '/api/addons/enabled',

        tenantErrorBoundary((req, res) => {

            res.setHeader('Cache-Control', 'private, no-store, max-age=0');

            res.json(getLegacyAddonsEnabledMap(req.tenant));

        })

    );

    router.get(
        '/api/tenants/:tenantIdParam/addons/enabled',
        tenantErrorBoundary((req, res) => {
            const param = String(req.params.tenantIdParam || '').trim();
            if (param !== req.tenant.id) {
                return res.status(404).json({ error: 'tenant_mismatch' });
            }
            res.setHeader('Cache-Control', 'private, no-store, max-age=0');
            return res.json(getPublicTenantAddonsEnabled(req.tenant));
        })
    );

    router.get(
        '/addons-client/:pluginId/*',
        tenantErrorBoundary((req, res) => {
            const pluginId = String(req.params.pluginId || '').trim();
            const rel = String(req.params[0] || '').replace(/^\/+/, '');
            if (!pluginId || !rel || rel.includes('..')) {
                return res.status(400).json({ error: 'bad_request' });
            }
            const discovered = findPluginForTenant(req.tenant, pluginId);
            if (!discovered || !isTenantPluginEnabled(req.tenant.id, pluginId)) {
                return res.status(404).json({ error: 'not_found' });
            }
            const filePath = path.join(discovered.addonRoot, rel);
            if (!isPathInsideTenantRoot(discovered.addonRoot, filePath)) {
                return res.status(403).json({ error: 'forbidden_path' });
            }
            if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
                return res.status(404).json({ error: 'not_found' });
            }
            res.type(path.extname(filePath));
            return res.sendFile(filePath);
        })
    );



    router.post(

        '/api/sign-asset-urls',

        tenantErrorBoundary(async (req, res) => {

            if (!isR2Enabled()) {

                return res.status(503).json({ error: 'signing_unavailable' });

            }

            if (!isTenantMetaverseHttpAuthorized(req)) {

                return res.status(401).json({ error: 'unauthorized' });

            }

            const pathsIn = req.body?.paths ?? req.body?.urls;

            if (!Array.isArray(pathsIn) || pathsIn.length === 0) {

                return res.status(400).json({ error: 'paths array required' });

            }

            const max = Math.min(pathsIn.length, 64);

            const paths = pathsIn.slice(0, max).map((p) => String(p || '').trim()).filter(Boolean);

            const signed = await signAssetPaths(req.tenant.id, paths);

            res.json({ signed });

        })

    );



    router.get(

        '/api/active-avatar',

        tenantErrorBoundary(async (req, res) => {

            res.setHeader('Cache-Control', 'private, no-store, max-age=0');

            const reg = await ensureAvatarRegistry(req.tenant);
            const avatarsDir = getTenantAvatarsDir(req.tenant.paths.TENANT_ROOT);
            const avatarId = resolveAvatarId(reg, avatarsDir, null);
            if (avatarId) {
                const entry = findAvatarById(reg, avatarId);
                const glbPath = avatarPublicPath(entry, req.tenant.id);
                if (glbPath) {
                    const body = {
                        path: glbPath,
                        glbPath,
                        format: avatarEntryFormat(entry),
                        animationSource: entry.animationSource || null,
                        animationMap: entry.animationMap,
                        animationClips: entry.animationClips,
                        displayScale: entry.displayScale ?? 1,
                    };
                    if (isR2StorageActive()) {
                        const signed = await signAssetPaths(req.tenant.id, [glbPath]);
                        body.signedUrl = signed[glbPath] || null;
                    }
                    return res.json(body);
                }
            }

            const legacyGlb = 'avatars/legacy-avatar.glb';
            const legacyPath = path.join(avatarsDir, 'legacy-avatar.glb');

            if (isR2StorageActive()) {
                const present = await tenantAssetExists(req.tenant, 'avatars', 'legacy-avatar.glb');
                if (present) {
                    return res.json({ path: legacyGlb, glbPath: legacyGlb });
                }
                const legacyModel = await tenantAssetExists(req.tenant, 'models', 'avatar.glb');
                return res.json({ path: legacyModel ? 'models/avatar.glb' : null });
            }

            if (fs.existsSync(legacyPath)) {
                return res.json({ path: legacyGlb, glbPath: legacyGlb });
            }

            const avatarPath = path.join(req.tenant.paths.MODELS_DIR, 'avatar.glb');
            if (!fs.existsSync(avatarPath)) {
                return res.json({ path: null });
            }

            res.json({ path: 'models/avatar.glb' });

        })

    );



    router.get(

        '/api/env-ibl-hdr',

        tenantErrorBoundary(async (req, res) => {

            res.setHeader('Cache-Control', 'private, no-store, max-age=0');

            if (isR2StorageActive()) {

                const present = await tenantAssetExists(req.tenant, 'env', 'default.hdr');

                return res.json({

                    path: 'env/default.hdr',

                    present,

                });

            }

            const destPath = path.join(req.tenant.paths.ENV_DIR, 'default.hdr');

            res.json({

                path: 'env/default.hdr',

                present: fs.existsSync(destPath),

            });

        })

    );



    router.post(
        '/api/moderate-display-name',
        createTenantPublicApiRateLimit(),
        tenantErrorBoundary(async (req, res) => {
            const displayName = String(req.body?.displayName || '').trim();
            if (!displayName) {
                return res.status(400).json({ error: 'name_required' });
            }
            if (displayName.length > 64) {
                return res.status(400).json({ error: 'name_too_long', maxLength: 64 });
            }
            if (!/^[\p{L}\p{N}_\- ]+$/u.test(displayName)) {
                return res.status(400).json({ error: 'invalid_name_chars' });
            }
            const moderation = await moderateDisplayNameForJoin({ displayName });
            if (!moderation.allowed) {
                return res.status(422).json({ error: 'display_name_rejected' });
            }
            res.json({ ok: true });
        }),
    );

    router.get(

        '/api/avatars',

        tenantErrorBoundary(async (req, res) => {

            res.setHeader('Cache-Control', 'private, no-store, max-age=0');

            const reg = await ensureAvatarRegistry(req.tenant);
            /** @type {object[]} */
            const avatars = [];
            for (const a of reg.avatars || []) {
                if (!hasCompleteAnimationMap(a)) continue;
                const glbPath = avatarPublicPath(a, req.tenant.id);
                if (!glbPath) continue;
                const item = {
                    id: a.id,
                    path: glbPath,
                    glbPath,
                    format: avatarEntryFormat(a),
                    animationSource: a.animationSource || null,
                    catalogEntryId: a.catalogEntryId || null,
                    animationMap: a.animationMap,
                    isDefault: !!a.isDefault,
                    displayScale: a.displayScale ?? 1,
                };
                if (isR2StorageActive()) {
                    const signed = await signAssetPaths(req.tenant.id, [glbPath]);
                    item.signedUrl = signed[glbPath] || null;
                }
                const thumbnailUrl = catalogThumbnailUrlForAvatarEntry(a);
                if (thumbnailUrl) {
                    item.thumbnailUrl = thumbnailUrl;
                }
                avatars.push(item);
            }
            res.json({ avatars });

        })

    );



    router.get(

        '/api/avatar/:avatarId',

        tenantErrorBoundary(async (req, res) => {

            res.setHeader('Cache-Control', 'private, no-store, max-age=0');

            const reg = await ensureAvatarRegistry(req.tenant);
            const entry = findAvatarById(reg, req.params.avatarId);
            if (!entry || !hasCompleteAnimationMap(entry)) {
                return res.status(404).json({ error: 'avatar_not_found' });
            }
            const glbPath = avatarPublicPath(entry, req.tenant.id);
            if (!glbPath) return res.status(404).json({ error: 'avatar_not_found' });

            const body = {
                id: entry.id,
                path: glbPath,
                glbPath,
                format: avatarEntryFormat(entry),
                animationSource: entry.animationSource || null,
                catalogEntryId: entry.catalogEntryId || null,
                animationMap: entry.animationMap,
                animationClips: entry.animationClips,
                displayScale: entry.displayScale ?? 1,
                isDefault: !!entry.isDefault,
            };
            if (isR2StorageActive()) {
                const signed = await signAssetPaths(req.tenant.id, [glbPath]);
                body.signedUrl = signed[glbPath] || null;
            }
            const thumbnailUrl = catalogThumbnailUrlForAvatarEntry(entry);
            if (thumbnailUrl) {
                body.thumbnailUrl = thumbnailUrl;
            }
            res.json(body);

        })

    );



    router.use('/models', (req, res, next) => {

        const tenant = req.tenant;

        createTenantAssetHandler(tenant, tenant.paths.MODELS_DIR, 'models')(req, res, next);

    });



    const sharedTenantAssetsDir = path.join(process.cwd(), 'tenants', '_shared');
    router.use('/tenants/_shared', (req, res, next) => {
        if (!fs.existsSync(sharedTenantAssetsDir)) {
            return res.status(404).type('text/plain').send('not found');
        }
        createTenantStaticHandler(req.tenant, sharedTenantAssetsDir, '/tenants/_shared')(req, res, next);
    });

    router.use('/avatars', (req, res, next) => {

        const tenant = req.tenant;

        const avatarsDir = getTenantAvatarsDir(tenant.paths.TENANT_ROOT);

        if (isR2StorageActive()) {

            return createTenantAssetHandler(tenant, avatarsDir, 'avatars')(req, res, next);

        }

        createTenantStaticHandler(tenant, avatarsDir, '/avatars')(req, res, next);

    });



    router.use('/images', (req, res, next) => {

        const tenant = req.tenant;

        createTenantAssetHandler(tenant, tenant.paths.IMAGES_DIR, 'images')(req, res, next);

    });



    router.use('/pdfs', (req, res, next) => {

        const tenant = req.tenant;

        createTenantAssetHandler(tenant, tenant.paths.PDFS_DIR, 'pdfs')(req, res, next);

    });



    router.use('/env', (req, res, next) => {

        const tenant = req.tenant;

        createTenantAssetHandler(tenant, tenant.paths.ENV_DIR, 'env')(req, res, next);

    });



    router.use('/simulations', (req, res, next) => {

        const tenant = req.tenant;

        createFdsSmokeStaticHandler(tenant)(req, res, next);

    });



    router.use('/vdbs', (req, res, next) => {

        const tenant = req.tenant;

        createTenantAssetHandler(tenant, tenant.paths.VDBS_DIR, 'vdbs')(req, res, next);

    });

    router.use('/chart-bgm', (req, res, next) => {
        const tenant = req.tenant;
        if (!isChartFeaturesEnabled(tenant)) {
            return res.status(503).json({
                error: '譜面機能はこのサーバーでは無効です',
                chartFeaturesEnabled: false,
            });
        }
        createTenantAssetHandler(tenant, tenant.paths.CHART_BGM_DIR, 'chart-bgm')(req, res, next);
    });

    const platformMusicDir = path.join(staticDir, 'music');
    router.use(
        '/music',
        tenantErrorBoundary((req, res) => {
            if (!isChartFeaturesEnabled(req.tenant)) {
                return res.status(404).end();
            }
            const rel = req.path.replace(/^\/+/, '');
            if (!rel || rel.includes('..')) {
                return res.status(403).end();
            }
            const filePath = path.join(platformMusicDir, rel);
            if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
                return res.status(404).end();
            }
            applyTenantLocalAssetCacheHeaders(res, 'music');
            res.sendFile(filePath);
        }),
    );



    router.get('/', (_req, res) => {

        res.sendFile(path.join(staticDir, 'tenant.html'));

    });



    return router;

}

