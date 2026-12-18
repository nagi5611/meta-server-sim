// test/tenant-avatar-thumbnail.test.js
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { catalogThumbnailUrlForAvatarEntry } from '../lib/tenant-avatar-thumbnail.js';

describe('catalogThumbnailUrlForAvatarEntry', () => {
    it('returns null without catalogEntryId', () => {
        assert.equal(catalogThumbnailUrlForAvatarEntry({}), null);
        assert.equal(catalogThumbnailUrlForAvatarEntry({ catalogEntryId: '' }), null);
    });

    it('returns null when catalog entry has no thumbnail', () => {
        assert.equal(catalogThumbnailUrlForAvatarEntry({ catalogEntryId: 'toggle-me' }), null);
    });
});