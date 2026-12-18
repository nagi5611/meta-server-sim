// lib/tenant-avatar-thumbnail.js — catalog thumbnail URL for tenant avatar registry entries
import { findCatalogEntryById } from './platform-avatar-catalog.js';

/**
 * @param {{ catalogEntryId?: string | null } | null | undefined} entry
 * @returns {string | null}
 */
export function catalogThumbnailUrlForAvatarEntry(entry) {
    const catalogEntryId = String(entry?.catalogEntryId || '').trim();
    if (!catalogEntryId) {
        return null;
    }
    const catalogEntry = findCatalogEntryById(catalogEntryId);
    const thumbnailUrl = catalogEntry?.thumbnailUrl
        ? String(catalogEntry.thumbnailUrl).trim()
        : '';
    return thumbnailUrl || null;
}