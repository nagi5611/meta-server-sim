// public/js/tenant-network-manager.js — テナント用 NetworkManager（リモート presence 同期補正）
import NetworkManager from '../../../metaverse-simple/public/js/network-manager.js';

/**
 * metaverse-simple の NetworkManager を拡張する。
 * ワールド読込の onLoadStart で setWorldViewDisplayReady(false) が呼ばれると
 * 親実装が _pendingRemotePlayerCreates を空にしてしまい、接続直後の current-players
 * が失われて既存プレイヤーのアバターが出ない問題を防ぐ。
 */
export default class TenantNetworkManager extends NetworkManager {
    /** @type {boolean} */
    _presencePruneAttached = false;

    /**
     * @param {Promise<unknown> | null} [adminEntryPromise]
     * @returns {Promise<boolean>}
     */
    async connect(adminEntryPromise = null) {
        const connected = await super.connect(adminEntryPromise);
        if (connected !== false) {
            this._attachRemotePresencePruneListeners();
        }
        return connected;
    }

    /**
     * players-update の非同期作成と player-left の競合後もゴーストを残さない
     */
    _attachRemotePresencePruneListeners() {
        if (this._presencePruneAttached || !this.socket) return;
        this._presencePruneAttached = true;

        this.socket.on('player-left', (playerId) => {
            if (!playerId) return;
            this._pendingRemotePlayerCreates = this._pendingRemotePlayerCreates.filter(
                (p) => p.id !== playerId,
            );
        });

        this.socket.on('players-update', (snapshot) => {
            void Promise.resolve(this._yieldBeforeHeavyRemotePlayerWork()).then(() => {
                this._pruneRemotePlayersFromSnapshot(snapshot);
            });
        });
    }

    /**
     * @param {unknown} snapshot
     */
    _pruneRemotePlayersFromSnapshot(snapshot) {
        const players = snapshot?.players || snapshot;
        if (!Array.isArray(players)) return;

        const active = new Set(
            players
                .filter((p) => p?.id && p.id !== this.myPlayerId && p.world === this.currentWorld)
                .map((p) => p.id),
        );

        this._pendingRemotePlayerCreates = this._pendingRemotePlayerCreates.filter((p) =>
            active.has(p.id),
        );

        for (const remoteId of [...this.playerManager.remotePlayers.keys()]) {
            if (active.has(remoteId)) continue;
            this._remoteAircraftOccupied.delete(remoteId);
            this.playerManager.removeRemotePlayer(remoteId);
        }
    }

    /**
     * 表示距離内のワールド表示が完了するまでリモートアバター作成を遅延する
     * @param {boolean} ready
     */
    setWorldViewDisplayReady(ready) {
        const wasReady = this._worldViewDisplayReady;
        this._worldViewDisplayReady = !!ready;
        if (ready && !wasReady) {
            this._enqueueSnapshotRemotePlayersForCreate();
        }
    }

    /**
     * 直近 players-update スナップショットから同ワールドのリモートを作成キューへ積む
     */
    _enqueueSnapshotRemotePlayersForCreate() {
        const players = this.lastPlayersSnapshot;
        if (!Array.isArray(players) || !players.length) return;
        for (const player of players) {
            this._queueRemotePlayerCreate(player);
        }
    }

    /**
     * 遅延キューに溜まったリモートプレイヤーを作成する
     */
    async flushPendingRemotePlayers() {
        this._enqueueSnapshotRemotePlayersForCreate();
        return super.flushPendingRemotePlayers();
    }
}