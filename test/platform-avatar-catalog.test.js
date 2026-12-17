import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    getAvatarCatalogCc0Entry,
    listEnabledAvatarCatalogEntries,
    loadAvatarCatalogCc0,
} from '../lib/platform-avatar-catalog.js';

describe('platform-avatar-catalog', () => {
    it('loads pinned CC0 entries', () => {
        const catalog = loadAvatarCatalogCc0();
        assert.ok(catalog.entries.length >= 2);
        const devil = getAvatarCatalogCc0Entry('27ccb24c-1fa1-4931-afed-e182b062c950');
        assert.equal(devil?.license, 'CC0');
        assert.equal(devil?.format, 'vrm');
    });

    it('lists only enabled entries', () => {
        const enabled = listEnabledAvatarCatalogEntries();
        assert.ok(enabled.length >= 2);
        assert.ok(enabled.every((e) => e.license === 'CC0'));
    });
});