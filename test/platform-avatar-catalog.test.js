import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    findCatalogEntryById,
    isCatalogEntryEnabled,
    listEnabledAvatarCatalogEntries,
} from '../lib/platform-avatar-catalog.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

describe('platform-avatar-catalog', () => {
    it('lists enabled pinned entries from data/platform', () => {
        const cc0 = path.join(root, 'data/platform/avatar-catalog-cc0.json');
        assert.ok(fs.existsSync(cc0), 'avatar-catalog-cc0.json must exist for deploy');
        const entries = listEnabledAvatarCatalogEntries();
        assert.ok(entries.length >= 1, 'at least one enabled catalog entry');
        for (const e of entries) {
            assert.equal(e.license, 'CC0');
            assert.ok(isCatalogEntryEnabled(e.id));
            assert.ok(findCatalogEntryById(e.id));
        }
    });
});