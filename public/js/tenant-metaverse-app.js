// public/js/tenant-metaverse-app.js — metaverse-simple コアをテナント向けに起動
import './tenant-runtime-shim.js';
import '../../../metaverse-simple/public/css/style.css';
import 'bootstrap-icons/font/bootstrap-icons.css';
import * as THREE from 'three';
globalThis.__metaverseSharedThree = THREE;
import '../../../metaverse-simple/public/js/addons/registry-game.js';
import SceneManager from '../../../metaverse-simple/public/js/scene-manager.js';
import PhysicsManager from '../../../metaverse-simple/public/js/physics-manager.js';
import CharacterController from '../../../metaverse-simple/public/js/character-controller.js';
import PlayerManager from './tenant-player-manager.js';
import TenantNetworkManager from './tenant-network-manager.js';
import WorldManager from '../../../metaverse-simple/public/js/world-manager.js';
import UIManager from '../../../metaverse-simple/public/js/ui-manager.js';
import ChatManager from './tenant-chat-manager.js';
import MenuManager from '../../../metaverse-simple/public/js/menu-manager.js';
import VoiceChatManager from '../../../metaverse-simple/public/js/voice-chat-manager.js';
import VideoChatManager from '../../../metaverse-simple/public/js/video-chat-manager.js';
import {
    patchVoiceChatManager,
    patchVideoChatManager,
    wireTenantVcReconnectHandlers,
} from './tenant-vc-reconnect-fixes.js';
import { patchMenuManagerAudioDevices } from './tenant-menu-audio-device-patch.js';

patchVoiceChatManager(VoiceChatManager);
patchVideoChatManager(VideoChatManager);
patchMenuManagerAudioDevices(MenuManager);
import CaptionManager from '../../../metaverse-simple/public/js/caption-manager.js';
import TenantPlayerActionMenu from './tenant-player-action-menu.js';
import MobileUIManager from '../../../metaverse-simple/public/js/mobile-ui-manager.js';
import MobileJoystickManager from '../../../metaverse-simple/public/js/mobile-joystick-manager.js';
import { TenantTeleportManager } from './tenant-teleport-manager.js';
import { getTenantIdFromPath, toTenantUrl } from './tenant-runtime-shim.js';
import { renderMetaversePortalNav } from './metaverse-portal-nav.js';
import { applyMetaverseI18nToDocument, t } from '../../../metaverse-simple/public/js/metaverse-i18n.js';
import { resolveEnvAssetHref } from './tenant-asset-resolve.js';
import {
    ensureControlSchemeChosen,
    isMobile,
} from '../../../metaverse-simple/public/js/mobile-utils.js';
import {
    runFrameUpdates,
    runClientInits,
    getImmersiveState,
} from '../../../metaverse-simple/lib/client-addon-registry.js';
import { DEFAULT_HDR_PATH } from '../../../metaverse-simple/public/js/ibl-setup.js';
import { TenantFdsSmokeManager } from './tenant-fds-smoke-manager.js';
import { ensureFdsSmokeBulkConfig } from './fds/fds-smoke-fetch-client.js';
import { FDS_SMOKE_PLAYBACK_STALL_MS } from './fds/fds-smoke-transfer-policy.js';
import { TenantFdsSmokeExposureMonitor } from './tenant-fds-smoke-exposure.js';
import { ensureFdsSmokeButtonPanel, isFdsSmokePanelButton } from './fds/fds-smoke-control-panel.js';
import {
    clearInMemoryAdminMetaverseEntry,
    fetchAdminMetaverseEntry,
} from './tenant-admin-metaverse-auth.js';
import IdleControlHint from '../../../metaverse-simple/public/js/idle-control-hint.js';
import { loadTenantPluginClientModules } from './tenant-plugin-client-loader.js';
import { tryResolveClientSpawn, applyClientSpawnPlan } from './client-spawn-registry.js';
import { loadClientConfigOnce } from './tenant-client-config.js';
import { applyTenantSceneTaikoPatch } from './tenant-scene-taiko-patch.js';
import { installTenantPdfjsGetDocumentShim } from './tenant-pdfjs-get-document-shim.js';
import { runTenantLoginGate } from './tenant-login-gate.js';
import { ensureViewDistanceCoversWorldModels } from './tenant-world-view-distance.js';
import { registerTenantAssetCacheServiceWorker } from './tenant-service-worker-register-shim.js';
import { navigateToLobbyAfterLogout } from './tenant-lobby-exit.js';
import { collectTeleporterDestinationUrls } from '../../lib/tenant-external-teleporter.js';
import { installTenantSkyboxTimeOfDay } from './tenant-skybox-time-of-day.js';
import '../css/tenant-room-presence-overlay.css';
import { TenantRoomPresenceOverlay } from './tenant-room-presence-overlay.js';

const DEFAULT_ROOM = 'lobby';

/** テナント退出時は公開ロビー（m.mmh-virtual.jp）へ遷移 */
MenuManager.prototype.logout = async function tenantLogout() {
    try {
        await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
    } catch {
        /* ignore */
    }
    try {
        await fetch('/admin/clear-metaverse-token', { credentials: 'include' });
    } catch {
        /* ignore */
    }
    localStorage.removeItem('username');
    localStorage.removeItem('userRole');
    clearInMemoryAdminMetaverseEntry();
    await navigateToLobbyAfterLogout();
};

/** 「ロビーに戻る」も公開ロビーへ（logout リダイレクトと同一） */
MenuManager.prototype.returnToLobby = async function tenantReturnToLobby() {
    await navigateToLobbyAfterLogout();
};

/** HDR 未配置時に RGBELoader が HTML 404 をパースして落ちるのを防ぐ */
const _loadIBLAsyncOrig = SceneManager.prototype._loadIBLAsync;
SceneManager.prototype._loadIBLAsync = async function patchedTenantLoadIBLAsync() {
    if (!this.scene || !this.renderer) return;
    try {
        const hdrUrl = await resolveEnvAssetHref(DEFAULT_HDR_PATH);
        const head = await fetch(hdrUrl, { method: 'HEAD' });
        if (!head.ok) {
            console.warn('[tenant-metaverse] IBL skipped (HDR missing):', hdrUrl);
            return;
        }
    } catch {
        console.warn('[tenant-metaverse] IBL skipped (HDR check failed)');
        return;
    }
    return _loadIBLAsyncOrig.call(this);
};

/**
 * テナント検証用: 操作方式未選択時はキーボードを既定にする（モーダル待ちで init が止まらない）
 */
function ensureTenantControlSchemeDefault() {
    try {
        const scheme = localStorage.getItem('metaverse-control-scheme');
        if (scheme !== 'touch' && scheme !== 'keyboard') {
            localStorage.setItem('metaverse-control-scheme', 'keyboard');
        }
    } catch {
        /* ignore */
    }
}

/**
 * ゲスト名を localStorage に用意
 */
function isTenantE2EHarnessEnabled() {
    return (
        document.documentElement?.dataset?.e2eHarness === '1' ||
        window.__TENANT_E2E_HARNESS__ === '1'
    );
}

function ensureGuestUsername() {
    try {
        const existing = localStorage.getItem('username');
        if (existing && existing.trim().length >= 2) return existing.trim();
        const guest = `Guest-${Math.floor(Math.random() * 9000) + 1000}`;
        localStorage.setItem('username', guest);
        return guest;
    } catch {
        return `Guest-${Math.floor(Math.random() * 9000) + 1000}`;
    }
}

class TenantMetaverseApp {
    constructor() {
        this.sceneManager = null;
        this.physicsManager = null;
        this.characterController = null;
        this.playerManager = null;
        this.networkManager = null;
        this.worldManager = null;
        this.teleportManager = null;
        this.uiManager = null;
        this.fdsSmokeManager = null;
        this.fdsSmokePanelManager = null;
        this.fdsSmokeExposureMonitor = null;
        /** @type {string | null} */
        this._pendingVcRoomId = null;
        /** @type {import('./tenant-taiko-game-manager.js').default | null} */
        this.taikoGameManager = null;
        /** @type {boolean} */
        this.chartFeaturesEnabled = false;
        this.menuManager = null;
        this.voiceChatManager = null;
        /** @type {TenantRoomPresenceOverlay | null} */
        this.roomPresenceOverlay = null;
        this.videoChatManager = null;
        this.chatManager = null;
        this.captionManager = null;
        this.playerActionMenu = null;
        this.playerBlockList = new Set();
        this.userRole = 'guest';
        this.isMobileMode = false;
        this.clock = 0;
        this.isPageVisible = true;
        this._pilotCamPosScratch = new THREE.Vector3();
        this._pilotCamQuatScratch = new THREE.Quaternion();
        this._frameCallback = null;
        this._worldReadyForNetwork = false;
        this._networkConnectPendingRoomSync = false;
        this.refreshLocalAvatarVisibility = null;
    }

    setupPageVisibility() {
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) {
                this.isPageVisible = false;
            } else {
                this.isPageVisible = true;
                this.clock = performance.now();
            }
        });
    }

    /**
     * WebXR 没入呈示中か（addon が未登録なら false）
     * @returns {boolean}
     */
    isImmersivePresenting() {
        return getImmersiveState();
    }

    formatFdsSmokeButtonPrompt(zone) {
        const message = (zone.message && String(zone.message).trim()) || '';
        const label = (zone.label && String(zone.label).trim()) || '';
        if (message && label) {
            return `${message} — [E] ${label}`;
        }
        if (message) return message;
        if (label) return `[E] ${label}`;
        return t('ui.glbAnimDefault');
    }

    updateFdsSmokeButtonZones(world) {
        if (!this.teleportManager || !this.worldManager) return;
        const worldId = world?.id || this.worldManager.getCurrentWorldId();
        if (!worldId) return;

        this.teleportManager.clearFdsSmokeInteractZonesForWorld(worldId);
        const buttons = Array.isArray(world?.fdsSmokeButtons) ? world.fdsSmokeButtons : [];
        for (const raw of buttons) {
            const btn = ensureFdsSmokeButtonPanel(raw);
            if (!btn?.fdsSmokeId || !btn.position) continue;
            if (isFdsSmokePanelButton(btn)) continue;
            this.teleportManager.addFdsSmokeInteractZone({
                id: btn.id,
                fdsSmokeId: btn.fdsSmokeId,
                position: btn.position,
                radius: btn.radius,
                label: btn.label,
                message: btn.message,
                playback: btn.playback,
                worldId,
            });
        }
    }

    /**
     * chartFeaturesEnabled 時のみ太鼓マネージャを初期化する
     */
    async _initTaikoIfEnabled() {
        if (!this.chartFeaturesEnabled) {
            this.teleportManager?.setTaikoCallback?.(null);
            return;
        }
        const { default: TaikoGameManager } = await import('./tenant-taiko-game-manager.js');
        this.taikoGameManager = new TaikoGameManager();
        this.taikoGameManager.init();
        this.teleportManager.setTaikoCallback((zone) => {
            this.taikoGameManager?.open(zone || null);
            try {
                document.exitPointerLock();
            } catch {
                /* ignore */
            }
            this.characterController?.resetMovement();
        });
        if (this.networkManager?.socket) {
            this.taikoGameManager.setSocket(this.networkManager.socket);
        }
        this.updateTaikoZones();
    }

    updateTaikoZones() {
        if (!this.taikoGameManager || !this.teleportManager?.addTaikoZone) {
            this.teleportManager?.clearTaikoZones?.();
            return;
        }
        const getTaikos = this.sceneManager.getTaikos?.bind(this.sceneManager);
        const taikos = typeof getTaikos === 'function' ? getTaikos() : [];
        const currentWorldId = this.worldManager.getCurrentWorldId();
        const world = this.worldManager.getWorld(currentWorldId);
        const models = world && Array.isArray(world.models) ? world.models : [];
        const countGroup = (gid) =>
            models.filter(
                (m) => m.taiko && m.taiko.multiplayer && String(m.taiko.groupId || '').trim() === gid,
            ).length;
        this.teleportManager.clearTaikoZones();
        taikos.forEach((taiko) => {
            const gid = taiko.groupId || '';
            const n = taiko.multiplayer && gid ? countGroup(gid) : 1;
            const slotCount = Math.min(3, Math.max(1, n));
            this.teleportManager.addTaikoZone({
                position: taiko.position,
                radius: taiko.radius,
                worldId: currentWorldId,
                multiplayer: taiko.multiplayer,
                groupId: gid,
                multiplayerChartId: taiko.multiplayerChartId || '',
                slotCount,
            });
        });
    }

    updateTeleportZones() {
        const teleporters = this.sceneManager.getTeleporters();
        const currentWorldId = this.worldManager.getCurrentWorldId();
        const worldConfig = this.worldManager.getWorld(currentWorldId);
        const externalUrlById = collectTeleporterDestinationUrls(worldConfig);

        const existingZones = this.teleportManager.getZonesForWorld(currentWorldId);
        if (existingZones.length > 0) {
            this.teleportManager.teleportZones = this.teleportManager.teleportZones.filter(
                (zone) => zone.worldId !== currentWorldId,
            );
        }

        teleporters.forEach((teleporter) => {
            const destinationUrl = externalUrlById.get(teleporter.id) || '';
            this.teleportManager.addZone({
                id: teleporter.id,
                position: teleporter.position,
                radius: teleporter.radius,
                destinationWorld: teleporter.destinationWorld,
                destinationUrl,
                label: teleporter.label,
                worldId: currentWorldId,
                access: teleporter.access || 'public',
                autoTeleport: !!teleporter.autoTeleport,
                autoTeleportOnContact: !!teleporter.autoTeleportOnContact,
            });
        });
        this.updateTaikoZones();
    }

    /**
     * リモートアバタークリックでプレイヤーアクションメニューを開く
     */
    setupRemotePlayerAvatarClick() {
        const canvas = document.getElementById('canvas');
        if (!canvas || !this.playerManager || !this.playerActionMenu || !this.sceneManager) return;

        const raycaster = new THREE.Raycaster();
        const mouse = new THREE.Vector2();
        if (!this._avatarMenuAnchor) {
            const anchor = document.createElement('div');
            anchor.style.position = 'fixed';
            anchor.style.width = '1px';
            anchor.style.height = '1px';
            anchor.style.pointerEvents = 'none';
            document.body.appendChild(anchor);
            this._avatarMenuAnchor = anchor;
        }

        this._onRemotePlayerAvatarPointerDown = (e) => {
            if (e.button !== 0) return;
            const rect = canvas.getBoundingClientRect();
            mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
            mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
            raycaster.setFromCamera(mouse, this.sceneManager.getCamera());
            const intersects = raycaster.intersectObjects(this.sceneManager.getScene().children, true);
            for (const hit of intersects) {
                const playerId = this.playerManager.getPlayerIdFromObject(hit.object);
                if (!playerId || playerId === this.networkManager?.myPlayerId) continue;
                const remote = this.playerManager.remotePlayers.get(playerId);
                const displayName =
                    remote?.userData?.username ||
                    `Player ${String(playerId).substring(0, 4)}`;
                this._avatarMenuAnchor.style.left = `${e.clientX}px`;
                this._avatarMenuAnchor.style.top = `${e.clientY}px`;
                this.playerActionMenu.open(this._avatarMenuAnchor, { playerId, displayName });
                e.preventDefault();
                e.stopPropagation();
                return;
            }
        };

        canvas.addEventListener('pointerdown', this._onRemotePlayerAvatarPointerDown);
    }

    async _resolveUserRole() {
        const adminEntry = await fetchAdminMetaverseEntry();
        if (adminEntry?.token) {
            this.userRole = 'admin';
            return;
        }
        this.userRole = localStorage.getItem('userRole') || 'guest';
    }

    async init() {
        const tenantId = getTenantIdFromPath();
        if (!tenantId) {
            document.body.innerHTML = '<p class="muted">tenant ID を URL から取得できません。</p>';
            return;
        }

        if (isTenantE2EHarnessEnabled()) {
            window.__tenantInitPhase = 'init-start';
        }

        applyMetaverseI18nToDocument();
        ensureTenantControlSchemeDefault();
        if (isTenantE2EHarnessEnabled()) {
            try {
                localStorage.setItem('metaverse-control-scheme', 'keyboard');
            } catch {
                /* ignore */
            }
        } else {
            await ensureControlSchemeChosen();
        }
        await runTenantLoginGate();
        if (isTenantE2EHarnessEnabled()) {
            window.__tenantInitPhase = 'after-login-gate';
        }
        void registerTenantAssetCacheServiceWorker();
        await ensureFdsSmokeBulkConfig();
        applyTenantSceneTaikoPatch();
        await installTenantPdfjsGetDocumentShim();
        try {
            const cfg = await loadClientConfigOnce();
            this.chartFeaturesEnabled =
                cfg && typeof cfg === 'object' && cfg.chartFeaturesEnabled === true;
        } catch {
            this.chartFeaturesEnabled = false;
        }
        ensureGuestUsername();
        await this._resolveUserRole();
        await loadTenantPluginClientModules();
        /** @type {import('./client-spawn-registry.js').ClientSpawnPlan|null} */
        this._pendingClientSpawnPlan = await tryResolveClientSpawn();
        if (isTenantE2EHarnessEnabled()) {
            window.__tenantInitPhase = 'after-plugins';
        }

        const titleEl = document.getElementById('tenant-title');
        if (titleEl) titleEl.textContent = tenantId;

        renderMetaversePortalNav(document.getElementById('metaverse-portal-links'), {
            hideSeriesLinks: true,
        });

        this.setupPageVisibility();
        this.isMobileMode = isMobile();

        this.sceneManager = new SceneManager();
        this.sceneManager.init();

        this.fdsSmokeManager = new TenantFdsSmokeManager(this.sceneManager.getScene());
        const { TenantFdsSmokePanelManager } = await import('./tenant-fds-smoke-panel-manager.js');
        this.fdsSmokePanelManager = new TenantFdsSmokePanelManager(
            this.sceneManager.getScene(),
            () => this.sceneManager.getCamera(),
            (panelConfig) => {
                void this.fdsSmokeManager.startPlayback(panelConfig.fdsSmokeId, {
                    fromFrame: panelConfig.playback?.fromFrame ?? 0,
                    loop: panelConfig.playback?.loop !== false,
                    framesPerSecond: panelConfig.playback?.framesPerSecond ?? 1,
                    secondsPerFrame: panelConfig.playback?.secondsPerFrame,
                }).then((started) => {
                    if (started) {
                        console.log(
                            `[tenant-metaverse] FDS smoke playback started (panel): ${panelConfig.fdsSmokeId}`,
                        );
                    }
                });
            },
        );

        this.physicsManager = new PhysicsManager();
        await this.physicsManager.init();

        this.uiManager = new UIManager();
        this.worldManager = new WorldManager(this.sceneManager);
        await this.worldManager.init();

        this.worldManager.onWorldChange((world) => {
            void this.fdsSmokeManager.loadForWorld(world);
            this.fdsSmokePanelManager?.loadForWorld(world);
            this.fdsSmokeExposureMonitor?.reset();
            this.updateFdsSmokeButtonZones(world);
            void this.onWorldChanged(world);
        });

        this.worldManager.setWorldLoadUiHandlers({
            begin: (opts) => this.uiManager.showWorldLoadProgress(opts.totalCount, opts),
            progress: (detail) => this.uiManager.updateWorldLoadProgress(detail),
            finalize: (beforePaint) => this.uiManager.finalizeWorldLoadProgress(beforePaint),
            onLoadStart: () => {
                this.networkManager?.setWorldViewDisplayReady(false);
            },
            onLoadComplete: async () => {
                this.networkManager?.setWorldViewDisplayReady(true);
                await this.networkManager?.flushPendingRemotePlayers();
                await this._flushPendingVcRoomChange();
            },
        });

        this.sceneManager.physicsManager = this.physicsManager;
        this.physicsManager.setSpawnPointGetter(() => this.worldManager.getSpawnPoint());

        this.teleportManager = new TenantTeleportManager(this.worldManager, this.uiManager);
        this.teleportManager.setUserRole(this.userRole);
        this.teleportManager.setFdsSmokeInteractPlayHandler((zone) => {
            void this.fdsSmokeManager.startPlayback(zone.fdsSmokeId, {
                fromFrame: zone.playback?.fromFrame ?? 0,
                loop: zone.playback?.loop !== false,
                framesPerSecond: zone.playback?.framesPerSecond ?? 1,
                secondsPerFrame: zone.playback?.secondsPerFrame,
            }).then((started) => {
                if (started) {
                    console.log(`[tenant-metaverse] FDS smoke playback started: ${zone.fdsSmokeId}`);
                }
            });
        });
        await this._initTaikoIfEnabled();

        this.teleportManager.setTeleportCallback((destinationWorld, teleporterId) => {
            const zone = this.teleportManager.teleportZones.find((z) => z.id === teleporterId);
            if (zone?.destinationUrl) {
                window.location.assign(zone.destinationUrl);
                return;
            }
            this.networkManager.changeWorld(destinationWorld, { teleporterId }, (err) => {
                if (err) {
                    alert(err.message || t('main.teleporterError'));
                    return;
                }
                this.worldManager.switchWorld(destinationWorld);
            });
        });

        const defaultWorldId = this._pendingClientSpawnPlan?.worldId
            ?? (this.worldManager.getWorld(DEFAULT_ROOM)
                ? DEFAULT_ROOM
                : (this.worldManager.getAllWorlds()[0]?.id || DEFAULT_ROOM));

        this.playerManager = new PlayerManager(this.sceneManager.getScene());
        this.fdsSmokeExposureMonitor = new TenantFdsSmokeExposureMonitor(
            this.sceneManager.getScene(),
            this.fdsSmokeManager,
            this.playerManager,
        );
        this.networkManager = new TenantNetworkManager(this.playerManager);
        this.networkManager.setWorldViewDisplayReady(false);
        this.networkManager.currentWorld = defaultWorldId;
        this.networkManager.setPostConnectHandler(async () => {
            await this._onNetworkPostConnect();
        });

        if (isTenantE2EHarnessEnabled()) {
            this.networkManager._applyE2EHarnessNetworkTuning?.();
        }

        await this.networkManager.connect();
        if (this.taikoGameManager?.setSocket) {
            this.taikoGameManager.setSocket(this.networkManager.socket);
        }
        if (isTenantE2EHarnessEnabled()) {
            window.__tenantInitPhase = 'after-socket-connect';
            this._publishTenantE2EHarness();
        }

        this.chatManager = new ChatManager(
            this.networkManager,
            this.playerManager,
            this.sceneManager,
            { initialMinimized: this.isMobileMode },
        );
        this.chatManager.setPlayerBlockedCheck((id) => this.playerBlockList.has(id));

        ensureViewDistanceCoversWorldModels(
            this.sceneManager,
            this.worldManager.getWorld(defaultWorldId),
        );

        await this.worldManager.loadWorld(defaultWorldId, () => {
            this.updateTeleportZones();
            this._worldReadyForNetwork = true;
            if (this._networkConnectPendingRoomSync) {
                this._networkConnectPendingRoomSync = false;
                void this._applyInitialRoomSync();
            }
        });

        const spawnPoint = this.worldManager.getSpawnPoint();
        this.characterController = new CharacterController(
            this.sceneManager.getCamera(),
            this.physicsManager,
        );
        this.characterController.setMobileMode(this.isMobileMode);
        this.teleportManager.setInputActiveCheck(() => this.characterController.isInputActive());
        if (this._pendingClientSpawnPlan) {
            await applyClientSpawnPlan(this, this._pendingClientSpawnPlan);
            this._pendingClientSpawnPlan = null;
            const pos = this.characterController.getPosition?.() ?? spawnPoint;
            await this.playerManager.createLocalPlayer(pos);
        } else {
            this.characterController.setPosition(spawnPoint.x, spawnPoint.y, spawnPoint.z);
            await this.playerManager.createLocalPlayer(spawnPoint);
        }
        this.networkManager.startSendingUpdates(this.characterController);

        this.voiceChatManager = new VoiceChatManager(this.networkManager.socket);
        this.roomPresenceOverlay = new TenantRoomPresenceOverlay(() => ({
            networkManager: this.networkManager,
            voiceChatManager: this.voiceChatManager,
        }));
        this.videoChatManager = new VideoChatManager(this.networkManager.socket);
        wireTenantVcReconnectHandlers(this);
        await this._joinVoiceAndVideoIfReady();

        this.chatManager.setCharacterController(this.characterController);

        this.captionManager = new CaptionManager(
            this.networkManager,
            this.playerManager,
            this.sceneManager,
        );
        this.captionManager.setCharacterController(this.characterController);
        this.captionManager.setPlayerBlockedCheck((id) => this.playerBlockList.has(id));

        this.playerActionMenu = new TenantPlayerActionMenu({
            blockList: this.playerBlockList,
            chatManager: this.chatManager,
            networkManager: this.networkManager,
            playerManager: this.playerManager,
            isAdmin: this.userRole === 'admin',
            onKick: (targetSocketId) => {
                if (this.userRole !== 'admin' || !this.networkManager?.socket?.connected) return;
                this.networkManager.socket.emit('admin-kick-player', { targetSocketId }, (res) => {
                    if (res?.ok) return;
                    alert(res?.message || 'キックに失敗しました。');
                });
            },
        });
        this.setupRemotePlayerAvatarClick();
        this._onMetaversePlayerNameMenu = (ev) => {
            const d = ev.detail;
            if (!d?.anchorEl || !d.playerId) return;
            this.playerActionMenu.open(d.anchorEl, {
                playerId: d.playerId,
                displayName: d.displayName || 'Player',
            });
        };
        window.addEventListener('metaverse-player-name-menu', this._onMetaversePlayerNameMenu);

        this.uiManager.setPlayerBlockedCheck((id) => this.playerBlockList.has(id));
        this.uiManager.setOnPlayerListNameMenu((playerId, displayName, anchorEl) => {
            this.playerActionMenu.open(anchorEl, { playerId, displayName });
        });
        this.uiManager.setOnPlayerListBlockedClick((playerId) => {
            this.playerBlockList.delete(playerId);
            this.networkManager.reapplyRemoteVisibilityForPlayer(playerId);
        });
        this.uiManager.setOnWatchVideo((peerId) => {
            if (this.videoChatManager) this.videoChatManager.showVideoContainer(peerId);
        });

        if (this.isMobileMode) {
            MobileJoystickManager.init(this.characterController);
            MobileUIManager.init();
            if (this.chatManager && !this.chatManager.isMinimized) {
                this.chatManager.toggleMinimize();
            }
        }

        this.menuManager = new MenuManager();
        this.menuManager.setVoiceChatManager(this.voiceChatManager);
        this.menuManager.setVideoChatManager(this.videoChatManager);
        this.menuManager.setCaptionManager(this.captionManager);
        this.menuManager.setReturnToLobbyCallback(() => {
            const world = this.worldManager.getWorld(DEFAULT_ROOM);
            if (world) {
                this.networkManager.changeWorld(DEFAULT_ROOM, {}, (err) => {
                    if (!err) {
                        ensureViewDistanceCoversWorldModels(this.sceneManager, world);
                        this.worldManager.loadWorld(DEFAULT_ROOM, () => {});
                    }
                });
            }
        });
        this.menuManager.setRestartWorldCallback(async () => {
            try {
                document.exitPointerLock();
            } catch {
                /* ignore */
            }
            this.characterController.resetMovement();
            const sp = this.worldManager.getSpawnPoint();
            this.characterController.setPosition(sp.x, sp.y, sp.z);
            this.characterController.resetVelocity();
            this.playerManager.updateLocalPlayer(
                { x: sp.x, y: sp.y, z: sp.z },
                this.characterController.getRotation(),
            );
        });
        this.menuManager.setSceneManager(this.sceneManager);
        this.menuManager.setPlayerManager(this.playerManager);
        void installTenantSkyboxTimeOfDay(this.sceneManager);
        this.sceneManager.applyGraphicsSettings(this.menuManager.settings);
        this.playerManager.applyVisualMode(this.menuManager.settings.visualMode);
        this.characterController.setHeadPositionProvider((out) =>
            this.playerManager.getLocalHeadWorldPosition(out),
        );

        this.refreshLocalAvatarVisibility = () => {
            if (!this.playerManager) return;
            const mode = this.menuManager?.settings?.viewMode || 'third';
            const hideForFirst = mode === 'first';
            const hideForAdmin = !!(this.networkManager && this.networkManager.adminInvisible);
            this.playerManager.setLocalPlayerVisible(!hideForFirst && !hideForAdmin);
        };

        this.characterController.setViewMode(this.menuManager.settings.viewMode || 'third');
        this.refreshLocalAvatarVisibility();
        this.menuManager.setViewModeChangeHandler((mode) => {
            this.characterController.setViewMode(mode);
            this.refreshLocalAvatarVisibility();
        });

        if (this.userRole === 'admin') {
            this.menuManager.setAdminMenuHandlers({
                onInvisibleChange: (enabled) => {
                    if (this.networkManager) {
                        this.networkManager.setAdminInvisible(enabled);
                        this.networkManager.flushPlayerUpdate?.(this.characterController);
                    }
                    this.refreshLocalAvatarVisibility();
                },
                onFlyChange: (enabled) => {
                    this.characterController?.setFlyMode(enabled);
                },
                onSpeedChange: (enabled) => {
                    this.characterController?.setAdminSpeedMultiplier(enabled ? 3 : 1);
                },
            });
            const adminLink = document.querySelector('#admin-menu .admin-menu-link');
            if (adminLink) adminLink.setAttribute('href', '/admin.html');
        }

        document.addEventListener('keydown', (e) => {
            if (e.code !== 'KeyV' || e.repeat) return;
            if (this.sceneManager?.getRenderer?.()?.xr?.isPresenting) return;
            const input = document.activeElement?.tagName?.toLowerCase();
            if (input === 'input' || input === 'textarea') return;
            const videoOn = (this.networkManager?.lastPlayersSnapshot || []).find((p) => p.vcVideoOn);
            if (videoOn && this.videoChatManager) {
                this.videoChatManager.showVideoContainer(videoOn.id);
                return;
            }
            this.menuManager?.toggleViewMode?.();
        });

        // 初回の移動系入力まで落下・歩行物理を止める（metaverse-simple main と同様）
        this.characterController.setSuspendPhysicsUntilGameplayInput(true);
        IdleControlHint.start(this);

        const socketRestarted = await this.networkManager.ensureConnectedAfterDisplayReady();
        if (socketRestarted) {
            this._rewireSocketConsumers();
            void this._joinVoiceAndVideoIfReady();
        }

        this.clock = performance.now();
        this._frameCallback = (timeMs) => this.frameUpdate(timeMs);
        const renderer = this.sceneManager.getRenderer();
        renderer.setAnimationLoop(this._frameCallback);
        window.addEventListener('beforeunload', () => {
            renderer.setAnimationLoop(null);
            IdleControlHint.stop();
            this.fdsSmokeManager?.dispose();
            this.fdsSmokePanelManager?.dispose();
            window.removeEventListener('metaverse-player-name-menu', this._onMetaversePlayerNameMenu);
            const canvas = document.getElementById('canvas');
            if (canvas && this._onRemotePlayerAvatarPointerDown) {
                canvas.removeEventListener('pointerdown', this._onRemotePlayerAvatarPointerDown);
            }
        });

        this.tenantId = tenantId;
        await runClientInits(this);

        console.log(`[tenant-metaverse] initialized for ${tenantId}`);
        document.documentElement.dataset.tenantMetaverseReady = 'true';
        if (isTenantE2EHarnessEnabled()) {
            this._publishTenantE2EHarness();
        }
    }

    _publishTenantE2EHarness() {
        window.__tenantE2E = {
                getMetaverseApp: () => this,
                getSocket: () => this.networkManager?.socket ?? null,
                getVoiceChatManager: () => this.voiceChatManager ?? null,
                getVideoChatManager: () => this.videoChatManager ?? null,
                getChatManager: () => this.chatManager ?? null,
                getNetworkManager: () => this.networkManager ?? null,
                getRemotePlayerCount: () => this.playerManager?.remotePlayers?.size ?? 0,
                getRemotePlayerIds: () =>
                    this.playerManager?.remotePlayers
                        ? [...this.playerManager.remotePlayers.keys()]
                        : [],
                getChatSystemMessageTexts: () =>
                    (this.chatManager?.getMessagesSnapshot?.() ?? [])
                        .filter((m) => m.isSystem)
                        .map((m) => m.text),
                getRoomPresenceOverlaySnapshot: () =>
                    this.roomPresenceOverlay?.getOverlaySnapshot?.() ?? null,
                getPositionTransportDiagnostics: () =>
                    this.networkManager?.getPositionTransportDiagnostics?.() ?? null,
                setPositionSocketFallback: (forced) =>
                    this.networkManager?.setPositionSocketFallback?.(forced),
                getCurrentWorldId: () => this.worldManager?.getCurrentWorldId?.() ?? null,
                fdsSmokeHasEntries: () => Boolean(this.fdsSmokeManager?.hasEntries()),
                countMeshesNamed: (name) => {
                    let total = 0;
                    let visible = 0;
                    const scene = this.sceneManager?.getScene?.();
                    scene?.traverse((obj) => {
                        if (obj.name !== name) return;
                        total += 1;
                        if (obj.visible) visible += 1;
                    });
                    return { total, visible };
                },
                switchToWorld: (worldId) =>
                    new Promise((resolve, reject) => {
                        if (!this.worldManager?.getWorld(worldId)) {
                            reject(new Error(`unknown world: ${worldId}`));
                            return;
                        }
                        this.networkManager.changeWorld(worldId, {}, (err) => {
                            if (err) {
                                reject(err);
                                return;
                            }
                            ensureViewDistanceCoversWorldModels(
                                this.sceneManager,
                                this.worldManager.getWorld(worldId),
                            );
                            this.worldManager.loadWorld(worldId, () => resolve(worldId));
                        });
                    }),
                loadFdsSmokeFromWorld: async (worldId) => {
                    const world = this.worldManager?.getWorld(worldId);
                    if (!world) {
                        throw new Error(`unknown world: ${worldId}`);
                    }
                    await this.fdsSmokeManager.loadForWorld(world);
                },
                startFdsSmokePlayback: async (smokeId, options = {}) =>
                    this.fdsSmokeManager?.startPlayback(smokeId, options) ?? false,
                seekFdsSmokeFrame: async (smokeId, frameIndex) =>
                    this.fdsSmokeManager?.seekToFrame(smokeId, frameIndex) ?? false,
                probeFdsSmokeAt: (x, y, z) =>
                    this.fdsSmokeManager?.sampleNormalizedSootAtWorld(
                        new THREE.Vector3(x, y, z),
                    ) ?? null,
                getFdsSmokeExposureSample: () =>
                    this.fdsSmokeExposureMonitor?.getLastSample?.() ?? null,
                setLocalPosition: (x, y, z) => {
                    this.characterController?.setPosition?.(x, y, z);
                },
                getFdsSmokePlaybackFrame: (smokeId) => {
                    const entry = this.fdsSmokeManager?._entries?.find((e) => e.id === smokeId);
                    return entry?.playback?.frameIndex ?? null;
                },
                tickFdsSmokePlayback: (deltaSeconds = 0.08) => {
                    const dt = Number(deltaSeconds);
                    if (!Number.isFinite(dt) || dt <= 0) return;
                    this.fdsSmokeManager?.update(dt);
                },
                warmFdsSmokeMultipartCache: async (smokeId) => {
                    const entry = this.fdsSmokeManager?._entries?.find((e) => e.id === smokeId);
                    const multipart = entry?.multipart;
                    if (!multipart?.parts?.length) {
                        return { parts: 0, loaded: 0 };
                    }
                    let loaded = 0;
                    /** @type {string[]} */
                    const failed = [];
                    for (const part of multipart.parts) {
                        try {
                            const data = await multipart.prefetchPart(part);
                            if (data) loaded += 1;
                            else failed.push(part.id);
                        } catch {
                            failed.push(part.id);
                        }
                        if (loaded % 2 === 0 || loaded === multipart.parts.length) {
                            console.log(
                                `[FDS smoke warm] parts cached ${loaded}/${multipart.parts.length}`,
                            );
                        }
                    }
                    let heads = 0;
                    for (const part of multipart.parts) {
                        if (multipart.isPartLoaded(part.id)) {
                            await multipart.prefetchAtlasHeadForPart(part).catch(() => {});
                            heads += 1;
                            if (heads % 2 === 0 || heads === multipart.parts.length) {
                                console.log(
                                    `[FDS smoke warm] atlas heads ${heads}/${multipart.parts.length}`,
                                );
                            }
                        }
                    }
                    return { parts: multipart.parts.length, loaded, failed };
                },
                getFdsSmokePlaybackState: (smokeId) => {
                    const entry = this.fdsSmokeManager?._entries?.find((e) => e.id === smokeId);
                    const pb = entry?.playback;
                    if (!pb) {
                        return null;
                    }
                    const frameCount = Number(pb.frameCount) || 0;
                    const frameIndex = Number(pb.frameIndex) || 0;
                    const maxFrame = frameCount > 0 ? frameCount - 1 : 0;
                    return {
                        frameIndex,
                        frameCount,
                        maxFrame,
                        playing: Boolean(pb.playing),
                        loop: Boolean(pb.loop),
                        secondsPerFrame: Number(pb.secondsPerFrame) || null,
                        atEnd: frameCount > 0 && frameIndex >= maxFrame && !pb.playing,
                    };
                },
                runFdsSmokePlaybackUntilEnd: async (smokeId, options = {}) => {
                    const secondsPerFrame = Number(options.secondsPerFrame ?? 0.08);
                    const tickDt = Number(options.tickDt ?? 0.12);
                    const ticksPerBatch = Math.max(1, Number(options.ticksPerBatch ?? 24));
                    const stallMs = Number(options.stallMs ?? FDS_SMOKE_PLAYBACK_STALL_MS);
                    const maxWallMs = Number(options.maxWallMs ?? 900_000);
                    const sampleEveryMs = Number(options.sampleEveryMs ?? 500);
                    const warmMultipart = options.warmMultipart !== false;

                    const readState = () =>
                        window.__tenantE2E.getFdsSmokePlaybackState(smokeId);

                    let multipartWarm = { parts: 0, loaded: 0, skipped: true };
                    if (warmMultipart) {
                        multipartWarm = await window.__tenantE2E.warmFdsSmokeMultipartCache(smokeId);
                    }

                    await window.__tenantE2E.startFdsSmokePlayback(smokeId, {
                        fromFrame: 0,
                        loop: false,
                        secondsPerFrame,
                    });

                    const timeline = [];
                    const t0 = performance.now();
                    let lastFrame = -1;
                    let lastAdvanceMs = t0;
                    let reachedEnd = false;

                    while (performance.now() - t0 < maxWallMs) {
                        for (let i = 0; i < ticksPerBatch; i += 1) {
                            window.__tenantE2E.tickFdsSmokePlayback(tickDt);
                        }
                        await new Promise((resolve) => {
                            requestAnimationFrame(() => requestAnimationFrame(resolve));
                        });

                        const state = readState();
                        const elapsedMs = performance.now() - t0;
                        if (!timeline.length || elapsedMs - timeline[timeline.length - 1].elapsedMs >= sampleEveryMs) {
                            timeline.push({ elapsedMs, ...state });
                        }

                        if (state?.frameIndex != null && state.frameIndex > lastFrame) {
                            lastFrame = state.frameIndex;
                            lastAdvanceMs = performance.now();
                        }

                        if (
                            state?.atEnd ||
                            (state?.maxFrame != null && state.frameIndex >= state.maxFrame && !state.playing)
                        ) {
                            reachedEnd = true;
                            break;
                        }

                        if (
                            !state?.playing &&
                            state?.frameIndex > 0 &&
                            state?.frameIndex < state?.maxFrame
                        ) {
                            return {
                                reachedEnd: false,
                                error: `playback stopped early at frame ${state.frameIndex}/${state.maxFrame}`,
                                finalState: state,
                                wallMs: elapsedMs,
                                timeline,
                                multipartWarm,
                            };
                        }

                        if (performance.now() - lastAdvanceMs >= stallMs) {
                            return {
                                reachedEnd: false,
                                error: `stalled at frame ${state?.frameIndex}/${state?.maxFrame} for ${stallMs}ms`,
                                finalState: state,
                                wallMs: elapsedMs,
                                timeline,
                                multipartWarm,
                            };
                        }
                    }

                    const finalState = readState();
                    return {
                        reachedEnd,
                        finalState,
                        wallMs: performance.now() - t0,
                        timeline,
                        multipartWarm,
                        success:
                            reachedEnd &&
                            finalState != null &&
                            finalState.frameIndex >= finalState.maxFrame &&
                            !finalState.playing,
                    };
                },
                getLocalPosition: () => {
                    const pos = this.characterController?.getPosition?.();
                    if (!pos) return null;
                    return { x: pos.x, y: pos.y, z: pos.z };
                },
                isPhysicsSuspended: () =>
                    Boolean(this.characterController?.isPhysicsSuspended?.()),
                holdMovementForE2e: (axis, durationMs = 500) =>
                    new Promise((resolve, reject) => {
                        const cc = this.characterController;
                        if (!cc) {
                            reject(new Error('characterController unavailable'));
                            return;
                        }
                        const ms = Math.max(0, Number(durationMs) || 0);
                        cc.notifyGameplayInputIntent();
                        const setters = {
                            forward: () => {
                                cc.moveForward = true;
                            },
                            backward: () => {
                                cc.moveBackward = true;
                            },
                            left: () => {
                                cc.moveLeft = true;
                            },
                            right: () => {
                                cc.moveRight = true;
                            },
                        };
                        const clear = () => {
                            cc.moveForward = false;
                            cc.moveBackward = false;
                            cc.moveLeft = false;
                            cc.moveRight = false;
                        };
                        const apply = setters[axis];
                        if (!apply) {
                            reject(new Error(`unknown movement axis: ${axis}`));
                            return;
                        }
                        apply();
                        window.setTimeout(() => {
                            clear();
                            const pos = cc.getPosition();
                            resolve(
                                pos
                                    ? { x: pos.x, y: pos.y, z: pos.z }
                                    : null,
                            );
                        }, ms);
                    }),
                tryBoardNearestAircraft: async () => {
                    const mgr = this.aircraftManager;
                    if (!mgr) throw new Error('aircraftManager missing');
                    mgr.refreshSlotsFromScene();
                    const feet = this.characterController?.getPosition?.();
                    if (feet) {
                        mgr.updateProximity(feet);
                    }
                    return mgr.tryBoardNearest();
                },
                setAircraftThrottle: (value) => {
                    const v = Math.max(0, Math.min(1, Number(value)));
                    const ctrl = this.aircraftController?._active;
                    if (ctrl && '_throttle' in ctrl) {
                        ctrl._throttle = v;
                    }
                },
                openTaikoSongSelect: () => {
                    this.taikoGameManager?.open(null);
                },
                isTaikoOverlayOpen: () => Boolean(this.taikoGameManager?.isOpen()),
                getChartFeaturesEnabled: () => this.chartFeaturesEnabled,
                getAircraftHud: () => {
                    const root = this.aircraftManager?.activeSlot?.root;
                    const y =
                        root?.position?.y ??
                        this.aircraftController?.aircraft?.position?.y ??
                        this.characterController?.getPosition?.()?.y ??
                        null;
                    return {
                        piloting: Boolean(this.aircraftManager?.isPiloting),
                        altitude: typeof y === 'number' && Number.isFinite(y) ? y : null,
                    };
                },
                getAircraftDebugState: () =>
                    typeof this.getAircraftDebugState === 'function'
                        ? this.getAircraftDebugState()
                        : null,
                runAircraftScenario: async (scenario) => {
                    if (typeof this.runAircraftScenario !== 'function') {
                        throw new Error('runAircraftScenario missing — is aircraft addon loaded?');
                    }
                    return this.runAircraftScenario(scenario);
                },
                tryBoardAircraftSlot: async (slotId) => {
                    const mgr = this.aircraftManager;
                    if (!mgr) throw new Error('aircraftManager missing');
                    return mgr.tryBoardSlot(slotId);
                },
        };
    }

    /**
     * メディアソープ Device の二重 load を避けつつ VC/Video VC をルーム変更
     * @param {import('../../../metaverse-simple/public/js/voice-chat-manager.js').default | null} manager
     * @param {string} roomId
     */
    async _safeMediaRoomChange(manager, roomId) {
        if (!manager || !roomId) return;
        const prior = manager.__safeMediaRoomChain ?? Promise.resolve();
        const next = prior
            .catch(() => {})
            .then(async () => {
                if (typeof manager.leaveRoom === 'function' && manager.isJoined) {
                    try {
                        await manager.leaveRoom();
                    } catch (e) {
                        console.warn('[VC] leaveRoom before change failed:', e);
                    }
                }
                if (typeof manager.joinRoom === 'function') {
                    await manager.joinRoom(roomId);
                } else if (typeof manager.changeRoom === 'function') {
                    await manager.changeRoom(roomId);
                }
            });
        manager.__safeMediaRoomChain = next;
        await next;
    }

    async onWorldChanged(world) {
        if (!world?.id) return;
        // init 中の初回 loadWorld は characterController より先に onWorldChange が走る
        if (!this.characterController) {
            return;
        }
        const spawnPoint = world.spawnPoint || this.worldManager.getSpawnPoint();
        this.characterController.setPosition(spawnPoint.x, spawnPoint.y, spawnPoint.z);
        this.characterController.resetVelocity();
        this.playerManager.updateLocalPlayer(
            { x: spawnPoint.x, y: spawnPoint.y, z: spawnPoint.z },
            this.characterController.getRotation(),
        );
        this.networkManager.changeWorld(world.id);
        this.updateTeleportZones();
        this.updateTaikoZones();

        this._pendingVcRoomId = world.id;
    }

    async _flushPendingVcRoomChange() {
        const roomId = this._pendingVcRoomId;
        if (!roomId) return;
        this._pendingVcRoomId = null;
        if (!this.networkManager?.socket?.connected) return;

        const tasks = [];
        if (this.voiceChatManager?.isJoined) {
            tasks.push(
                this._safeMediaRoomChange(this.voiceChatManager, roomId).catch((error) => {
                    console.error('[VC] Failed to change room:', error);
                }),
            );
        }
        if (this.videoChatManager?.isJoined) {
            tasks.push(
                this._safeMediaRoomChange(this.videoChatManager, roomId).catch((error) => {
                    console.error('[Video VC] Failed to change room:', error);
                }),
            );
        }
        if (tasks.length) {
            await Promise.all(tasks);
        }
    }

    async _onNetworkPostConnect() {
        if (!this._worldReadyForNetwork) {
            this._networkConnectPendingRoomSync = true;
            return;
        }
        await this._applyInitialRoomSync();
        await this._joinVoiceAndVideoIfReady();
    }

    /**
     * Socket 差し替え後に socket 参照を持つ各マネージャを更新する
     */
    _rewireSocketConsumers() {
        const sock = this.networkManager?.socket;
        if (!sock) return;
        if (this.taikoGameManager?.setSocket) this.taikoGameManager.setSocket(sock);
        if (this.voiceChatManager) this.voiceChatManager.socket = sock;
        if (this.videoChatManager) this.videoChatManager.socket = sock;
        if (this.captionManager?.setSocket) this.captionManager.setSocket(sock);
        if (this.chatManager?.rebindNetworkEvents) this.chatManager.rebindNetworkEvents();
    }

    async _applyInitialRoomSync() {
        if (!this.networkManager?.socket?.connected || !this.worldManager) return;
        const roomId = this.worldManager.getCurrentWorldId() || DEFAULT_ROOM;
        if (roomId === DEFAULT_ROOM) return;
        await new Promise((resolve) => {
            this.networkManager.changeWorld(roomId, {}, (err) => {
                if (err) console.error('[Network] Initial room sync failed:', err);
                resolve();
            });
        });
    }

    async _joinVoiceAndVideoIfReady() {
        if (!this.networkManager?.socket?.connected) return;
        const roomId = this.worldManager?.getCurrentWorldId() || DEFAULT_ROOM;
        if (this.voiceChatManager && !this.voiceChatManager.isJoined) {
            await this._safeMediaRoomChange(this.voiceChatManager, roomId).catch((error) => {
                console.error('[VC] Failed to auto-join:', error);
            });
        }
        if (this.videoChatManager && !this.videoChatManager.isJoined) {
            await this._safeMediaRoomChange(this.videoChatManager, roomId).catch((error) => {
                console.error('[Video VC] Failed to auto-join:', error);
            });
        }
    }

    /**
     * メインフレーム。WebXR 時は第2引数に XRFrame が渡る場合がある。
     * @param {number} timeMs
     * @param {XRFrame} [_xrFrame]
     */
    frameUpdate(timeMs, _xrFrame) {
        const currentTime = timeMs;
        let deltaTime = (currentTime - this.clock) / 1000;
        this.clock = currentTime;

        const MAX_DELTA_TIME = 0.1;
        if (deltaTime > MAX_DELTA_TIME) deltaTime = MAX_DELTA_TIME;

        runFrameUpdates(this, deltaTime, timeMs, _xrFrame);

        this.fdsSmokeManager?.update(deltaTime);
        this.fdsSmokePanelManager?.update();
        this.fdsSmokeExposureMonitor?.update(deltaTime);

        const immersiveActive = this.isImmersivePresenting();
        const simGameplayActive =
            this.isPageVisible || immersiveActive || isTenantE2EHarnessEnabled();
        if (simGameplayActive) {
            if (
                this.aircraftManager?.isPiloting &&
                this.aircraftController &&
                !this._aircraftScenarioRunnerDriving
            ) {
                this.aircraftController.update(deltaTime);
            }
            if (this.aircraftManager?.isPassenger && this.aircraftController) {
                this.aircraftController.updatePassengerCamera();
            }
            if (
                this.aircraftManager &&
                (this.aircraftManager.isPiloting || this.aircraftManager.isPassenger)
            ) {
                const snap = this.aircraftManager.getBoardingHudSnapshot();
                if (snap) {
                    this.uiManager.updateAircraftHudTelemetry(snap);
                }
                this.aircraftManager.updateMinimap?.();
            }

            this.characterController.update(deltaTime);

            let position = this.characterController.getPosition();
            let rotation = this.characterController.getRotation();
            const movementState = this.characterController.getMovementState();
            if (this.aircraftManager?.isPiloting && this.aircraftController) {
                const cam = this.aircraftController.getNetworkCameraPose();
                if (cam?.position && cam?.quaternion) {
                    this._pilotCamPosScratch.set(cam.position.x, cam.position.y, cam.position.z);
                    this._pilotCamQuatScratch.set(
                        cam.quaternion.x,
                        cam.quaternion.y,
                        cam.quaternion.z,
                        cam.quaternion.w,
                    );
                    position = this._pilotCamPosScratch;
                    rotation = this._pilotCamQuatScratch;
                }
            }
            this.playerManager.updateLocalPlayer(position, rotation, movementState);

            const viewDistanceM = this.sceneManager.graphicsOptions.viewDistanceM;
            const vas = this.worldManager.getViewDistanceStreaming();
            if (vas) {
                void vas.tick(position, viewDistanceM).catch((err) => {
                    console.warn('[VAS] tick error:', err);
                });
            }

            this.sceneManager.updatePrefabLodVisibility(position);
            this.sceneManager.updateDrawDistanceCulling(position);
            this.playerManager.updateRemoteDrawDistance(position, viewDistanceM);

            if (this.teleportManager) {
                this.teleportManager.update(position);
            }

            if (
                this.fdsSmokePanelManager?.isAimingAtPlayButton()
                && this.fdsSmokePanelManager.shouldShowCrosshair()
            ) {
                this.uiManager.hideTeleportPrompt();
            } else if (this.taikoGameManager?.isOpen()) {
                this.uiManager.hideTeleportPrompt();
            } else if (this.teleportManager?.nearestTaikoZone) {
                this.uiManager.showTaikoPrompt();
            } else if (this.teleportManager?.nearestFdsSmokeInteractZone) {
                this.uiManager.showGlbAnimInteractPrompt(
                    this.formatFdsSmokeButtonPrompt(this.teleportManager.nearestFdsSmokeInteractZone),
                );
            } else if (this.teleportManager?.nearestZone) {
                this.uiManager.showTeleportPrompt(this.teleportManager.nearestZone.label);
            } else {
                this.uiManager.hideTeleportPrompt();
            }
        }

        this.sceneManager.updateAnimations();
        this.sceneManager.updateGltfAnimationMixers(deltaTime);
        this.playerManager.updateAnimations(deltaTime);

        if (this.uiManager && this.worldManager && this.networkManager) {
            const world = this.worldManager.getCurrentWorld();
            const position = this.characterController?.getPosition?.() ?? null;
            const playerCount = this.playerManager?.getPlayerCount?.() ?? 0;
            const pingStatus = this.networkManager.getPingStatus();
            const myId = this.networkManager.myPlayerId;
            const players = (this.networkManager.lastPlayersSnapshot || []).map((p) => {
                if (p.id !== myId) return p;
                if (pingStatus.noResponse || pingStatus.connecting || pingStatus.reconnecting) {
                    return { ...p, pingMs: null };
                }
                if (pingStatus.pingMs != null) {
                    return { ...p, pingMs: pingStatus.pingMs };
                }
                return p;
            });
            this.uiManager.updateInfoPanel(world?.name || '-', position, playerCount, players);
            this.uiManager.updatePingDisplay(pingStatus);
        }

        this.roomPresenceOverlay?.update();

        if (this.fdsSmokeManager?.hasEntries()) {
            this.fdsSmokeManager.prepareRender(
                this.sceneManager.getRenderer(),
                this.sceneManager.getScene(),
                this.sceneManager.getCamera(),
            );
        }
        this.sceneManager.render();
    }
}

const app = new TenantMetaverseApp();
app.init().catch((err) => {
    console.error('[tenant-metaverse] init failed:', err);
    const el = document.getElementById('socket-status');
    if (el) el.textContent = `初期化エラー: ${err instanceof Error ? err.message : String(err)}`;
});
