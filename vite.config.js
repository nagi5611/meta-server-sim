import path from 'node:path';
import fs from 'node:fs';
import { defineConfig } from 'vite';
import {
    isFdsSmokeBulkDisabled,
    resolveFdsSmokeBulkPort,
} from './lib/fds-smoke-bulk-process.js';

const projectRoot = path.resolve(process.cwd());
const simpleRoot = path.resolve(projectRoot, '..', 'metaverse-simple');
const threeMeshUiEntry = path.join(simpleRoot, 'node_modules/three-mesh-ui/build/three-mesh-ui.module.js');
const socketIoOriginal = path.join(projectRoot, 'node_modules/socket.io-client/build/esm/index.js');
const simpleAssetResolve = path.join(simpleRoot, 'public/js/asset-resolve.js');
const tenantAssetResolve = path.join(projectRoot, 'public/js/tenant-asset-resolve.js');
const simpleMeshBvhClient = path.join(simpleRoot, 'public/js/mesh-bvh-worker-client.js');
const tenantMeshBvhClient = path.join(projectRoot, 'public/js/tenant-mesh-bvh-worker-client.js');
const simpleMetaverseI18n = path.join(simpleRoot, 'public/js/metaverse-i18n.js');
const simpleServiceWorkerRegister = path.join(simpleRoot, 'public/js/service-worker-register.js');
const tenantServiceWorkerRegister = path.join(projectRoot, 'public/js/tenant-service-worker-register-shim.js');

/** tenant パスと API / Socket / HTML を Node (3002) へプロキシ */
const devPort = parseInt(String(process.env.VITE_DEV_PORT || '3003'), 10) || 3003;
const nodeDevPort = parseInt(String(process.env.PORT || '3002'), 10) || 3002;
const fdsSmokeBulkPort = resolveFdsSmokeBulkPort(nodeDevPort);
const simulationsProxyTarget =
    fdsSmokeBulkPort && !isFdsSmokeBulkDisabled()
        ? `http://127.0.0.1:${fdsSmokeBulkPort}`
        : `http://127.0.0.1:${nodeDevPort}`;

const tenantProxy = {
    target: 'http://localhost:3002',
    changeOrigin: true,
    ws: true,
    configure(proxy) {
        proxy.on('proxyReq', (proxyReq) => {
            proxyReq.setHeader('X-Forwarded-Proto', 'https');
            proxyReq.setHeader('X-Forwarded-Host', `localhost:${devPort}`);
        });
    },
};
/** tenant ID 1 セグメント */
const TENANT_SEGMENT = '[A-Za-z0-9][A-Za-z0-9-]*';

/** 本番は tenant import map の bare `three` に委譲し vendor-three との二重読込を防ぐ */
function isThreeBareModuleId(id) {
    return id === 'three' || id.startsWith('three/');
}

/**
 * @param {string} srcDir
 * @param {string} destDir
 */
function copyDirRecursive(srcDir, destDir) {
    if (!fs.existsSync(srcDir)) return;
    fs.mkdirSync(destDir, { recursive: true });
    for (const name of fs.readdirSync(srcDir)) {
        const srcPath = path.join(srcDir, name);
        const destPath = path.join(destDir, name);
        const stat = fs.statSync(srcPath);
        if (stat.isDirectory()) {
            copyDirRecursive(srcPath, destPath);
            continue;
        }
        if (!stat.isFile()) continue;
        fs.copyFileSync(srcPath, destPath);
    }
}

/** dist ビルド後に pre_xr をコピー（本番 GET /pre_xr 用） */
function copyPreXrAssets() {
    return {
        name: 'copy-pre-xr-assets',
        closeBundle() {
            const publicDir = path.join(projectRoot, 'public');
            const distDir = path.join(projectRoot, 'dist');
            copyDirRecursive(path.join(publicDir, 'pre_xr'), path.join(distDir, 'pre_xr'));
        },
    };
}

export default defineConfig({
    root: 'public',
    envDir: projectRoot,
    plugins: [copyPreXrAssets()],
    resolve: {
        dedupe: ['three'],
        alias: [
            {
                find: /^three$/,
                replacement: path.join(projectRoot, 'node_modules/three/build/three.module.js'),
            },
            {
                find: /^three\/addons\/(.*)$/,
                replacement: `${path.join(projectRoot, 'node_modules/three/examples/jsm')}/$1`,
            },
            {
                find: 'pdfjs-dist-original',
                replacement: path.join(simpleRoot, 'node_modules/pdfjs-dist/build/pdf.mjs'),
            },
            {
                find: /^pdfjs-dist$/,
                replacement: path.join(projectRoot, 'public/js/tenant-pdfjs-dist-entry.js'),
            },
            {
                find: /^pdfjs-dist\/(.*)$/,
                replacement: `${path.join(simpleRoot, 'node_modules/pdfjs-dist')}/$1`,
            },
            {
                find: 'socket.io-client-original',
                replacement: socketIoOriginal,
            },
            {
                find: 'socket.io-client',
                replacement: path.join(projectRoot, 'public/js/tenant-socket-io-shim.js'),
            },
            {
                find: '@metaverse-simple/asset-resolve-original',
                replacement: simpleAssetResolve,
            },
            {
                find: simpleAssetResolve,
                replacement: tenantAssetResolve,
            },
            {
                find: simpleMeshBvhClient,
                replacement: tenantMeshBvhClient,
            },
            {
                find: simpleServiceWorkerRegister,
                replacement: tenantServiceWorkerRegister,
            },
            {
                find: '@metaverse-simple/setting.js',
                replacement: path.join(simpleRoot, 'public/js/setting.js'),
            },
            {
                find: /^@metaverse-simple\/addons\/(.*)$/,
                replacement: `${path.join(simpleRoot, 'addons')}/$1`,
            },
            {
                find: '/js/metaverse-i18n.js',
                replacement: simpleMetaverseI18n,
            },
            {
                find: '/js/three-cdn-entry.js',
                replacement: path.join(projectRoot, 'node_modules/three/build/three.module.js'),
            },
            {
                find: 'mediasoup-client',
                replacement: path.join(simpleRoot, 'node_modules/mediasoup-client/lib/index.js'),
            },
        ],
    },
    optimizeDeps: {
        exclude: ['three-mesh-bvh'],
    },
    worker: {
        format: 'es',
    },
    server: {
        port: devPort,
        strictPort: true,
        host: true,
        open: devPort === 3003 ? '/' : false,
        fs: {
            allow: [projectRoot, simpleRoot],
        },
        proxy: {
            '/api': tenantProxy,
            '/admin': tenantProxy,
            '/console': tenantProxy,
            '/admin.html': tenantProxy,
            '/admin-tenant.html': tenantProxy,
            '/metaverse-simple-static': tenantProxy,
            '/js/metaverse-i18n.js': tenantProxy,
            '/api/addons': tenantProxy,
            [`^/${TENANT_SEGMENT}/api`]: tenantProxy,
            [`^/${TENANT_SEGMENT}/socket.io`]: tenantProxy,
            [`^/${TENANT_SEGMENT}/models`]: tenantProxy,
            [`^/${TENANT_SEGMENT}/avatars`]: tenantProxy,
            [`^/${TENANT_SEGMENT}/images`]: tenantProxy,
            [`^/${TENANT_SEGMENT}/music`]: tenantProxy,
            [`^/${TENANT_SEGMENT}/chart-bgm`]: tenantProxy,
            [`^/${TENANT_SEGMENT}/pdfs`]: tenantProxy,
            [`^/${TENANT_SEGMENT}/env`]: tenantProxy,
            [`^/${TENANT_SEGMENT}/simulations`]: {
                target: simulationsProxyTarget,
                changeOrigin: true,
                configure(proxy) {
                    proxy.on('proxyReq', (proxyReq) => {
                        proxyReq.setHeader('X-Forwarded-Proto', 'https');
                        proxyReq.setHeader('X-Forwarded-Host', `localhost:${devPort}`);
                    });
                },
            },
            [`^/${TENANT_SEGMENT}/addons-client`]: tenantProxy,
            [`^/${TENANT_SEGMENT}/?$`]: tenantProxy,
        },
    },
    build: {
        outDir: '../dist',
        emptyOutDir: true,
        rollupOptions: {
            input: {
                main: path.join(projectRoot, 'public/index.html'),
                tenant: path.join(projectRoot, 'public/tenant.html'),
                admin: path.join(projectRoot, 'public/admin.html'),
                adminLegacyTenant: path.join(projectRoot, 'public/admin-legacy-tenant.html'),
                adminLegacyTenantWorldEdit: path.join(
                    projectRoot,
                    'public/admin-legacy-tenant-world-edit.html'
                ),
            },
            external: (id) => isThreeBareModuleId(id),
            output: {
                manualChunks(id) {
                    if (isThreeBareModuleId(id) || id.includes('node_modules/three/')) return undefined;
                    if (id.includes('node_modules/three-mesh-bvh')) return 'vendor-mesh-bvh';
                    if (id.includes('node_modules/socket.io-client')) return 'vendor-socketio';
                    if (id.includes('node_modules')) return 'vendor';
                },
            },
        },
    },
});
