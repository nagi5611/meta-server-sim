import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { prepareTenantAvatarFromCatalog } from '../lib/tenant-avatar-catalog-mirror.js';
import {
    findAvatarByCatalogEntryId,
    getTenantAvatarsDir,
    readAvatarRegistry,
} from '../lib/tenant-avatar-registry.js';

const CATALOG_ID = '27ccb24c-1fa1-4931-afed-e182b062c950';

function makeTenant(root) {
    return {
        id: 'mirror-test',
        paths: {
            TENANT_ROOT: root,
            MODELS_DIR: path.join(root, 'models'),
            PDFS_DIR: path.join(root, 'pdfs'),
            IMAGES_DIR: path.join(root, 'images'),
            ENV_DIR: path.join(root, 'env'),
            CHART_BGM_DIR: path.join(root, 'chart-bgm'),
        },
    };
}

describe('tenant-avatar-catalog-mirror', () => {
    it('downloads once and reuses registry entry for same catalogEntryId', async () => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tenant-mirror-'));
        const tenant = makeTenant(root);
        let fetches = 0;
        const fetchImpl = async () => {
            fetches += 1;
            return {
                ok: true,
                status: 200,
                arrayBuffer: async () => new Uint8Array([0x76, 0x72, 0x6d, 0x31]).buffer,
            };
        };

        const first = await prepareTenantAvatarFromCatalog(tenant, CATALOG_ID, { fetchImpl });
        assert.equal(first.ok, true);
        assert.equal(first.reused, false);
        assert.equal(fetches, 1);

        const avatarsDir = getTenantAvatarsDir(root);
        const reg = readAvatarRegistry(avatarsDir);
        const found = findAvatarByCatalogEntryId(reg, CATALOG_ID);
        assert.ok(found);
        assert.equal(found.animationSource, 'shared-vrma-v1');

        const second = await prepareTenantAvatarFromCatalog(tenant, CATALOG_ID, { fetchImpl });
        assert.equal(second.ok, true);
        assert.equal(second.reused, true);
        assert.equal(second.tenantAvatarId, first.tenantAvatarId);
        assert.equal(fetches, 1);
    });

    it('rejects models larger than 15MB', async () => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tenant-mirror-big-'));
        const tenant = makeTenant(root);
        const big = new Uint8Array(15 * 1024 * 1024 + 1);
        const result = await prepareTenantAvatarFromCatalog(tenant, CATALOG_ID, {
            fetchImpl: async () => ({
                ok: true,
                status: 200,
                arrayBuffer: async () => big.buffer,
            }),
        });
        assert.equal(result.ok, false);
        assert.equal(result.error, 'catalog_file_too_large');
    });
});