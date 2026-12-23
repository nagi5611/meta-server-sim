// server.js — metaverse-simulation プラットフォームコア

import 'dotenv/config';
import { warnIfEnvFileInsecure } from './lib/env-file-permissions.js';
import './lib/discord-console-webhook-install.js';

warnIfEnvFileInsecure();

import express from 'express';

import http from 'http';

import path from 'path';

import fs from 'fs';

import { fileURLToPath } from 'url';

import {

    getPortalLinksForRequest,

    getTenantPublicUrl,

    resolveServerBootConfig,

} from './lib/platform-network-config.js';

import { resolveLobbyPublicUrl } from './lib/lobby-public-url.js';
import { getSkyTimeState, resolveSkyTimeEpochMs } from './lib/sky-time-of-day.js';

import { loadTenantRegistry, listTenants } from './lib/tenant-registry.js';
import { reconcileAllTenantsAssetsToR2 } from './lib/tenant-r2-sync.js';

import { tenantResolver } from './lib/tenant-context.js';

import { createTenantRouter } from './lib/tenant-api.js';

import { registerTenantSocketServers } from './lib/tenant-socket.js';
import {
    initTenantPluginsPlatform,
    registerTenantPluginShutdownHooks,
    setSharedTenantRouter,
} from './lib/tenant-plugin-runtime.js';

import { isValidTenantId } from './lib/tenant-id.js';

import { registerPlatformAdmin } from './lib/platform-admin.js';
import { registerPlatformLobbyRoutes } from './lib/platform-lobby-routes.js';
import { registerPlatformShareJoinRoutes } from './lib/platform-share-join-routes.js';
import { registerPlatformLobbyServiceRoutes } from './lib/platform-lobby-service-routes.js';
import { registerPlatformLobbyAuthRoutes } from './lib/platform-lobby-auth-routes.js';
import { ensureLobbyCatalogSeeded } from './lib/platform-lobby-bootstrap.js';

import { initPlatformRuntime } from './lib/platform-runtime.js';
import { ensureTenantMediasoupWorkers } from './lib/tenant-socket-features.js';
import { notifyDiscordActivity, registerActivityShutdownSignals } from './lib/discord-activity-webhook.js';
import { startFdsSmokeBulkServer, stopFdsSmokeBulkServer } from './lib/fds-smoke-bulk-process.js';
import { initUsersDb } from './db/users.js';

const __filename = fileURLToPath(import.meta.url);

const __dirname = path.dirname(__filename);



const boot = resolveServerBootConfig();

registerActivityShutdownSignals();

for (const w of boot.warnings) {

    console.warn(`[metaverse-simulation] ${w}`);

}



const isNodeProduction = process.env.NODE_ENV === 'production';

const isProductionBuild =

    isNodeProduction && fs.existsSync(path.join(__dirname, 'dist', 'index.html'));

const STATIC_DIR = path.join(__dirname, isProductionBuild ? 'dist' : 'public');

const SIMPLE_PUBLIC_DIR = path.resolve(__dirname, '..', 'metaverse-simple', 'public');



const {

    port: PORT,

    host: HOST,

    useReverseProxy,

    requireSecureHttp,

    trustProxy,

    proxyDomainPortMap,

    proxyServiceDomain: PROXY_SERVICE_DOMAIN,

    socketCorsOrigins,

} = boot;



const { loaded: tenants, skipped } = loadTenantRegistry();

void ensureLobbyCatalogSeeded({ syncToWorker: true }).then((result) => {
    if (result.seeded) {
        console.log(
            `[lobby] catalog seeded from ${tenants.length} tenant(s); workerSync=${JSON.stringify(result.workerSync)}`,
        );
    }
});

const app = express();

const httpServer = http.createServer(app);



app.use(express.json({ limit: '10mb' }));



if (useReverseProxy && trustProxy) {

    app.set('trust proxy', trustProxy);

}



if (requireSecureHttp && useReverseProxy && !app.get('trust proxy')) {

    console.warn(

        '[security] REQUIRE_SECURE_HTTP=1 with USE_REVERSE_PROXY=1 but trust proxy is off; set TRUST_PROXY=1.'

    );

}



if (requireSecureHttp) {
    app.use((req, res, next) => {
        if (req.secure) return next();
        // ローカル wait-on・監視用（REQUIRE_SECURE_HTTP 時も HTTP で生存確認可能）
        if (req.path === '/api/health' || req.path === '/mcp-wallet-smoke.html') return next();
        return res.status(403).send('HTTPS required');
    });
}

const SHARED_VRM_ANIM_DIR = path.join(__dirname, 'tenants', '_shared', 'vrm-animations');
if (fs.existsSync(SHARED_VRM_ANIM_DIR)) {
    app.use('/shared/vrm-animations', express.static(SHARED_VRM_ANIM_DIR, { index: false }));
}

registerPlatformLobbyServiceRoutes(app);
registerPlatformLobbyAuthRoutes(app);
registerPlatformAdmin(app, { staticDir: STATIC_DIR });

initTenantPluginsPlatform();
registerTenantPluginShutdownHooks(httpServer);

if (fs.existsSync(SIMPLE_PUBLIC_DIR)) {
    app.use('/metaverse-simple-static', express.static(SIMPLE_PUBLIC_DIR, { index: false }));
    const simpleSharedJs = [
        'metaverse-i18n.js',
        'metaverse-i18n-locales-ko-zh-tw.js',
        'prefab-glb-fetch-worker.js',
        'mesh-bvh-worker.js',
    ];
    const tenantSharedJsDir = path.join(__dirname, 'public', 'js');
    for (const jsName of simpleSharedJs) {
        app.get(`/js/${jsName}`, (_req, res) => {
            const tenantOverride = path.join(tenantSharedJsDir, jsName);
            const abs = fs.existsSync(tenantOverride)
                ? tenantOverride
                : path.join(SIMPLE_PUBLIC_DIR, 'js', jsName);
            if (!fs.existsSync(abs)) {
                return res.status(404).type('text/plain').send('not found');
            }
            res.type('application/javascript');
            res.setHeader('Cache-Control', 'public, max-age=86400');
            return res.sendFile(abs);
        });
    }
}

const matsuyamaFlightsClientDir = path.join(__dirname, 'addons', 'matsuyama-flights', 'client');
if (fs.existsSync(matsuyamaFlightsClientDir)) {
    app.use('/addons/matsuyama-flights/client', express.static(matsuyamaFlightsClientDir, { index: false }));
}

const xrClientDir = path.join(__dirname, 'addons', 'xr', 'client');
if (fs.existsSync(xrClientDir)) {
    app.use('/addons/xr/client', express.static(xrClientDir, { index: false }));
}

const preXrIndexDist = path.join(__dirname, 'dist', 'pre_xr', 'index.html');
const preXrIndexPublic = path.join(__dirname, 'public', 'pre_xr', 'index.html');
const sendPreXrIndex = (req, res) => {
    const file = fs.existsSync(preXrIndexDist) ? preXrIndexDist : preXrIndexPublic;
    if (!fs.existsSync(file)) {
        return res.status(404).send('pre_xr not installed');
    }
    return res.sendFile(file);
};
app.get('/pre_xr', sendPreXrIndex);
app.get('/pre_xr/', sendPreXrIndex);



initPlatformRuntime(httpServer, { corsOrigins: socketCorsOrigins });



registerPlatformLobbyRoutes(app);
registerPlatformShareJoinRoutes(app);

app.get('/api/health', (_req, res) => {

    res.json({ ok: true, service: 'metaverse-simulation-platform' });

});

app.get('/mcp-wallet-smoke.html', (_req, res) => {
    const smokePath = path.join(__dirname, 'public', 'mcp-wallet-smoke.html');
    if (!fs.existsSync(smokePath)) {
        return res.status(404).type('text/plain').send('mcp-wallet-smoke.html not found');
    }
    res.sendFile(smokePath);
});



app.get('/api/tenants', (_req, res) => {

    res.json({

        tenants: listTenants().map((t) => ({

            id: t.id,

            displayName: t.displayName,

            url: getTenantPublicUrl(t.id) || `/${t.id}/`,

        })),

        skipped,

    });

});



app.get('/api/client-config', (req, res) => {

    res.setHeader('Cache-Control', 'private, no-store, max-age=0');

    res.json({

        service: 'metaverse-simulation-platform',

        proxyServiceDomain: PROXY_SERVICE_DOMAIN || null,

        portalLinks: getPortalLinksForRequest(req),

        lobbyPublicUrl: resolveLobbyPublicUrl(),

        skyTime: getSkyTimeState(Date.now(), resolveSkyTimeEpochMs()),

    });

});

app.get('/api/sky-time', (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.json(getSkyTimeState(Date.now(), resolveSkyTimeEpochMs()));
});

if (isProductionBuild) {
    app.use(
        '/assets',
        express.static(path.join(STATIC_DIR, 'assets'), {
            index: false,
            maxAge: '365d',
            immutable: true,
        }),
    );
}

app.use(express.static(STATIC_DIR, { index: false }));

const PUBLIC_DIR = path.join(__dirname, 'public');
/** Production dist omits public/css and public/js; mount before /:tenantId to avoid tenantId=css|js. */
app.use('/css', express.static(path.join(PUBLIC_DIR, 'css'), { index: false }));
app.use('/js', express.static(path.join(PUBLIC_DIR, 'js'), { index: false }));

app.get('/favicon.ico', (_req, res) => {
    const icoPath = path.join(PUBLIC_DIR, 'favicon.ico');
    const fallbackPng = path.join(PUBLIC_DIR, 'images', 'judge.png');
    if (fs.existsSync(icoPath)) {
        res.type('image/x-icon');
        return res.sendFile(icoPath);
    }
    if (fs.existsSync(fallbackPng)) {
        res.type('image/png');
        return res.sendFile(fallbackPng);
    }
    return res.status(204).end();
});

app.get('/', (_req, res) => {

    res.sendFile(path.join(STATIC_DIR, 'index.html'));

});



app.get('/:tenantId', (req, res, next) => {

    const tenantId = String(req.params.tenantId || '').trim();

    if (!isValidTenantId(tenantId)) return next();

    if (req.path !== `/${tenantId}`) return next();

    return res.redirect(301, `/${tenantId}/`);

});



const tenantRouter = createTenantRouter(STATIC_DIR);
setSharedTenantRouter(tenantRouter);

app.use('/:tenantId', tenantResolver, tenantRouter);



registerTenantSocketServers(httpServer, tenants, { corsOrigins: socketCorsOrigins });



/**

 * listen 失敗（EADDRINUSE 等）を握りつぶさず、nodemon が無限クラッシュループに入らないようにする

 * @param {NodeJS.ErrnoException} err

 */

function handleHttpServerError(err) {

    if (err.code === 'EADDRINUSE') {

        console.error(

            `[metaverse-simulation] Port ${PORT} is already in use on ${HOST}. ` +

                'Another dev server may still be running.'

        );

        console.error('[metaverse-simulation] Run: npm run dev:free-ports');

        process.exit(1);

        return;

    }

    console.error('[metaverse-simulation] HTTP server error:', err);

    process.exit(1);

}



/** nodemon 再起動時にポートを確実に解放する */

function shutdownHttpServer(signal) {

    console.log(`[metaverse-simulation] ${signal} received, closing HTTP server...`);

    stopFdsSmokeBulkServer();

    try {
        if (typeof httpServer.closeAllConnections === 'function') {
            httpServer.closeAllConnections();
        }
    } catch {
        /* ignore */
    }

    httpServer.close(() => {

        process.exit(0);

    });

    setTimeout(() => {

        console.error('[metaverse-simulation] forced shutdown after timeout');

        process.exit(1);

    }, 5000).unref();

}



httpServer.on('error', handleHttpServerError);

process.once('SIGTERM', () => shutdownHttpServer('SIGTERM'));

process.once('SIGINT', () => shutdownHttpServer('SIGINT'));



async function bootHttpServer() {
    try {
        await startFdsSmokeBulkServer({ host: HOST, mainPort: PORT });
    } catch (err) {
        console.error('[fds-smoke-bulk] startup failed:', err);
    }

    try {
        await initUsersDb();
    } catch (err) {
        console.error('[users] init failed:', err);
    }

    httpServer.listen(PORT, HOST, () => {

    void ensureTenantMediasoupWorkers().catch((err) => {
        console.error('[metaverse-simulation] mediasoup worker init failed:', err);
    });

    void reconcileAllTenantsAssetsToR2(tenants)
        .then((report) => {
            if (report.skipped) return;
            for (const t of report.tenants) {
                if (t.skipped) continue;
                console.log(
                    `[tenant-r2-sync] ${t.tenantId}: uploaded=${t.uploaded}, skipped=${t.skippedCount}, errors=${t.errors}`
                );
            }
        })
        .catch((err) => {
            console.error('[tenant-r2-sync] startup reconcile failed:', err);
        });

    console.log(`[metaverse-simulation] platform http://localhost:${PORT}`);

    console.log(`[metaverse-simulation] tenants loaded: ${tenants.map((t) => t.id).join(', ') || '(none)'}`);

    if (skipped.length > 0) {

        console.log(`[metaverse-simulation] tenants skipped: ${skipped.length}`);

    }

    if (boot.configSource !== 'env') {

        console.log(`[metaverse-simulation] network config: ${boot.configPath} (${boot.configSource})`);

    }

    if (useReverseProxy) {

        console.log('USE_REVERSE_PROXY: TLS terminates at nginx/Caddy etc.');

        if (proxyDomainPortMap.size > 0) {

            const lines = [...proxyDomainPortMap.entries()]

                .map(([h, p]) => `  ${h} -> ${p}`)

                .join('\n');

            console.log(`PROXY_DOMAIN_PORT_MAP:\n${lines}`);

        }

        if (PROXY_SERVICE_DOMAIN) {

            console.log(`PROXY_SERVICE_DOMAIN (this process): ${PROXY_SERVICE_DOMAIN}`);

        }

    }

    notifyDiscordActivity('server_start', {
        detail: `platform :${PORT}${PROXY_SERVICE_DOMAIN ? ` (${PROXY_SERVICE_DOMAIN})` : ''}`,
    });

    });
}

void bootHttpServer();

