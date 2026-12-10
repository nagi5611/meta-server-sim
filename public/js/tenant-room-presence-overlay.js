// public/js/tenant-room-presence-overlay.js — 左上: 在室者・接続・トランスポート表示

import {
    buildPresenceUserRows,
    formatConnectionStatusForOverlay,
    formatPositionTransportLine,
} from '../../lib/tenant-room-presence-overlay-format.js';
import { readTenantPositionSyncTransportHook } from '../../lib/tenant-position-sync-transport.js';
import { readVcTransportSummary } from './tenant-vc-transport-stats.js';

const STORAGE_COLLAPSED_KEY = 'tenant-room-presence-overlay-collapsed';

/**
 * テナントワールド左上の在室・接続オーバーレイ
 */
export class TenantRoomPresenceOverlay {
    /**
     * @param {() => {
     *   networkManager?: object;
     *   voiceChatManager?: object;
     * } | null} getRuntime
     */
    constructor(getRuntime) {
        this.getRuntime = getRuntime;
        this.root = null;
        this.collapsed = false;
        /** @type {{ labelJa: string } | null} */
        this._vcSummary = null;
        this._vcPollAt = 0;
        this._vcPollInFlight = false;
        /** @type {number | null} */
        this._lastPingMs = null;
        this._ensureDom();
        this._restoreCollapsed();
    }

    _ensureDom() {
        if (this.root) return;
        const existing = document.getElementById('tenant-room-presence-overlay');
        if (existing) {
            this.root = existing;
            return;
        }

        const root = document.createElement('div');
        root.id = 'tenant-room-presence-overlay';
        root.className = 'tenant-room-presence-overlay';
        root.setAttribute('role', 'region');
        root.setAttribute('aria-label', '在室者と接続状態');

        root.innerHTML = `
            <button type="button" class="tenant-room-presence-header" id="tenant-room-presence-toggle" aria-expanded="true">
                <span class="tenant-room-presence-title">在室<span class="tenant-room-presence-count" id="tenant-room-presence-count" data-testid="tenant-room-presence-count"></span></span>
                <span class="tenant-room-presence-chevron" aria-hidden="true">▾</span>
            </button>
            <div class="tenant-room-presence-body" id="tenant-room-presence-body">
                <ul class="tenant-room-presence-users" id="tenant-room-presence-users" data-testid="tenant-room-presence-users"></ul>
                <div class="tenant-room-presence-meta">
                    <div class="tenant-room-presence-row">
                        <span class="tenant-room-presence-k">接続</span>
                        <span id="tenant-room-presence-connection" data-testid="tenant-room-presence-connection">—</span>
                    </div>
                    <div class="tenant-room-presence-row">
                        <span class="tenant-room-presence-k">Ping</span>
                        <span id="tenant-room-presence-ping" data-testid="tenant-room-presence-ping">—</span>
                    </div>
                    <div class="tenant-room-presence-row">
                        <span class="tenant-room-presence-k">位置同期</span>
                        <span id="tenant-room-presence-position" data-testid="tenant-room-presence-position-transport">—</span>
                    </div>
                    <div class="tenant-room-presence-row tenant-room-presence-row--vc" id="tenant-room-presence-vc-row" hidden>
                        <span class="tenant-room-presence-k">音声</span>
                        <span id="tenant-room-presence-vc" data-testid="tenant-room-presence-vc-transport">—</span>
                    </div>
                </div>
            </div>
        `;

        document.body.appendChild(root);
        this.root = root;

        const toggle = root.querySelector('#tenant-room-presence-toggle');
        toggle?.addEventListener('click', () => this.setCollapsed(!this.collapsed));
        this._syncTopOffset();
        window.addEventListener('resize', () => this._syncTopOffset(), { passive: true });
    }

    _syncTopOffset() {
        if (!this.root) return;
        const proBtn = document.getElementById('pro-mode-settings-btn');
        const proVisible =
            proBtn &&
            proBtn.offsetParent !== null &&
            getComputedStyle(proBtn).display !== 'none';
        const extra = proVisible ? 48 : 0;
        this.root.style.setProperty('--tenant-presence-top-offset', `${8 + extra}px`);
    }

    _restoreCollapsed() {
        try {
            this.collapsed = localStorage.getItem(STORAGE_COLLAPSED_KEY) === '1';
        } catch {
            this.collapsed = false;
        }
        this._applyCollapsedUi();
    }

    /**
     * @param {boolean} collapsed
     */
    setCollapsed(collapsed) {
        this.collapsed = collapsed;
        try {
            localStorage.setItem(STORAGE_COLLAPSED_KEY, collapsed ? '1' : '0');
        } catch {
            /* ignore */
        }
        this._applyCollapsedUi();
    }

    _applyCollapsedUi() {
        if (!this.root) return;
        this.root.classList.toggle('tenant-room-presence-overlay--collapsed', this.collapsed);
        const toggle = this.root.querySelector('#tenant-room-presence-toggle');
        toggle?.setAttribute('aria-expanded', this.collapsed ? 'false' : 'true');
    }

    /**
     * Playwright / 手動検証用スナップショット
     */
    getOverlaySnapshot() {
        const usersEl = document.getElementById('tenant-room-presence-users');
        const labels = usersEl
            ? [...usersEl.querySelectorAll('li')].map((li) => li.textContent?.trim() || '')
            : [];
        return {
            userLabels: labels,
            connection: document.getElementById('tenant-room-presence-connection')?.textContent?.trim() || '',
            ping: document.getElementById('tenant-room-presence-ping')?.textContent?.trim() || '',
            positionTransport:
                document.getElementById('tenant-room-presence-position')?.textContent?.trim() || '',
            vcTransport: document.getElementById('tenant-room-presence-vc')?.textContent?.trim() || '',
            collapsed: this.collapsed,
        };
    }

    /**
     * フレームごとに呼ぶ
     */
    update() {
        const runtime = this.getRuntime?.();
        const networkManager = runtime?.networkManager;
        const voiceChatManager = runtime?.voiceChatManager;

        if (!networkManager) return;

        const socketConnected = Boolean(networkManager.socket?.connected);
        const pingStatus =
            typeof networkManager.getPingStatus === 'function'
                ? networkManager.getPingStatus()
                : null;
        const rawPingMs =
            typeof networkManager.pingMs === 'number' && Number.isFinite(networkManager.pingMs)
                ? networkManager.pingMs
                : null;
        if (typeof pingStatus?.pingMs === 'number' && Number.isFinite(pingStatus.pingMs)) {
            this._lastPingMs = pingStatus.pingMs;
        } else if (rawPingMs != null) {
            this._lastPingMs = rawPingMs;
        }
        const conn = formatConnectionStatusForOverlay(pingStatus, socketConnected, {
            lastPingMs: this._lastPingMs,
        });

        const myId = networkManager.myPlayerId ?? null;
        const players = networkManager.lastPlayersSnapshot || [];
        const rows = buildPresenceUserRows(players, myId);

        const usersEl = document.getElementById('tenant-room-presence-users');
        const countEl = document.getElementById('tenant-room-presence-count');
        if (countEl) {
            countEl.textContent = rows.length > 0 ? ` (${rows.length})` : '';
        }

        if (usersEl) {
            if (rows.length === 0) {
                usersEl.innerHTML = '<li class="tenant-room-presence-empty">—</li>';
            } else {
                usersEl.innerHTML = rows
                    .map(
                        (r) =>
                            `<li data-player-id="${r.id}" data-testid="tenant-room-presence-user-row">${r.label}</li>`,
                    )
                    .join('');
            }
        }

        const connEl = document.getElementById('tenant-room-presence-connection');
        if (connEl) connEl.textContent = conn.labelJa;

        const pingEl = document.getElementById('tenant-room-presence-ping');
        if (pingEl) pingEl.textContent = conn.pingText;

        const posEl = document.getElementById('tenant-room-presence-position');
        if (posEl) {
            posEl.textContent = formatPositionTransportLine(
                networkManager,
                readTenantPositionSyncTransportHook(),
            );
        }

        const now = Date.now();
        if (voiceChatManager && now - this._vcPollAt > 2500 && !this._vcPollInFlight) {
            this._vcPollAt = now;
            this._vcPollInFlight = true;
            readVcTransportSummary(voiceChatManager)
                .then((summary) => {
                    this._vcSummary = summary;
                })
                .finally(() => {
                    this._vcPollInFlight = false;
                });
        }

        const vcRow = document.getElementById('tenant-room-presence-vc-row');
        const vcEl = document.getElementById('tenant-room-presence-vc');
        if (vcRow && vcEl && this._vcSummary?.labelJa) {
            vcRow.hidden = false;
            vcEl.textContent = this._vcSummary.labelJa;
        } else if (vcRow) {
            vcRow.hidden = true;
        }
    }
}