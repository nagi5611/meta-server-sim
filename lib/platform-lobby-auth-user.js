/**
 * @param {'student'|'teacher'} kind
 * @param {{ id: number, username: string, displayName: string, avatarUrl?: string, selectedCatalogEntryId?: string, banned?: boolean, lobbyRole?: string }} user
 */
export function buildLobbyAuthUser(kind, user) {
    const lobbyRole = String(user.lobbyRole || 'user');
    const role = lobbyRole === 'admin' ? 'admin' : 'member';
    const selectedCatalogEntryId = String(user.selectedCatalogEntryId || '').trim();
    return {
        userId: `${kind}-${user.id}`,
        kind,
        id: user.id,
        username: user.username,
        displayName: user.displayName,
        avatarUrl: String(user.avatarUrl || ''),
        ...(selectedCatalogEntryId ? { selectedCatalogEntryId } : {}),
        role,
        banned: Boolean(user.banned),
        lobbyRole,
    };
}