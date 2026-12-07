// public/js/tenant-network-manager.js — テナント用 NetworkManager（リモート presence 同期補正）
import NetworkManager from '../../../metaverse-simple/public/js/network-manager.js';

/**
 * metaverse-simple の NetworkManager を拡張する。
 * ワールド読込の onLoadStart で setWorldViewDisplayReady(false) が呼ばれると
 * 親実装が _pendingRemotePlayerCreates を空にしてしまい、接続直後の current-players
 * が失われて既存プレイヤーのアバターが出ない問題を防ぐ。
 */
export default class TenantNetworkManager extends NetworkManager {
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