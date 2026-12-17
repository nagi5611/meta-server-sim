// public/js/tenant-zep-ui-adapter.js — wire ZEP chrome to legacy tenant controls
import {
    initZepUiShell,
    showZepToast,
    syncAdminMenuRow,
    mountPlayerListMirror,
    setChatDeskOpen,
    openZepSheet,
    closeZepSheet,
} from './tenant-zep-ui-shell.js';
import { initZepChatReactions } from './tenant-zep-ui-reactions.js';
import { renderZepIcon } from './zep-icons.js';

const LEGACY_MAP = {
    mic: 'mic-btn',
    cam: 'video-btn',
    share: 'video-btn',
    speaker: 'speaker-btn',
    captions: 'captions-btn',
    stamp: 'stamp-btn',
    react: null,
    settings: 'settings-btn',
    admin: 'admin-menu-btn',
    exit: 'logout-btn',
    help: 'help-btn',
};

/**
 * Initialize ZEP UI and legacy bridges.
 */
export function initTenantZepUiAdapter() {
    initZepUiShell();
    wrapLegacyControls();
    mountMobileZepControls();
    mountChatUi();
    wireLegacyButtons();
    wireSettingsOpen();
    watchPlayerList();
    watchProMode();
    initZepChatReactions();
    window.setInterval(syncPlayerCounts, 1500);
    syncPlayerCounts();
    exposeAdminSync();
}

function wrapLegacyControls() {
    const menu = document.getElementById('menu-bar');
    const mobileToggle = document.getElementById('mobile-menu-toggle');
    const proFab = document.getElementById('pro-mode-settings-btn');
    let legacy = document.getElementById('zep-legacy-controls');
    if (!legacy) {
        legacy = document.createElement('div');
        legacy.id = 'zep-legacy-controls';
        legacy.className = 'zep-sr-only';
        document.body.appendChild(legacy);
    }
    [menu, mobileToggle, proFab].forEach((el) => {
        if (el && el.parentElement !== legacy) {
            legacy.appendChild(el);
        }
    });
}

/**
 * モバイル用スティック／ジャンプを ZEP chrome 内に載せ、見た目クラスを付与する。
 */
function mountMobileZepControls() {
    const app = document.querySelector('#zep-ui-root .app');
    const mobileRoot = document.getElementById('mobile-controls');
    if (!app || !mobileRoot) {
        return;
    }
    if (mobileRoot.parentElement !== app) {
        app.appendChild(mobileRoot);
    }
    mobileRoot.classList.add('zep-mobile-controls-layer');

    const zone = document.getElementById('joystick-left-zone');
    if (zone && !zone.closest('.joystick')) {
        const ring = document.createElement('div');
        ring.className = 'joystick';
        ring.setAttribute('role', 'application');
        ring.setAttribute('aria-label', '移動スティック');
        zone.parentElement?.insertBefore(ring, zone);
        ring.appendChild(zone);
        let knob = zone.querySelector('.knob');
        if (!knob) {
            knob = document.createElement('span');
            knob.className = 'knob zep-joystick-knob';
            knob.setAttribute('aria-hidden', 'true');
            zone.appendChild(knob);
        }
    }

    const jumpBtn = document.getElementById('mobile-jump-btn');
    if (jumpBtn && !jumpBtn.classList.contains('jump')) {
        jumpBtn.classList.add('jump');
        const label = jumpBtn.textContent?.trim() || 'ジャンプ';
        jumpBtn.setAttribute('aria-label', jumpBtn.getAttribute('aria-label') || label);
        jumpBtn.textContent = '';
        jumpBtn.insertAdjacentHTML('afterbegin', renderZepIcon('jump', 24, ''));
    }

    const interact = document.getElementById('mobile-interact-btn');
    if (interact) {
        interact.classList.add('zep-mobile-interact');
    }
}

/**
 * レガシー input を ZEP chatbar 向け textarea に差し替える（id は維持）。
 */
function upgradeChatInputForZep() {
    const input = document.getElementById('chat-input');
    if (!input || input.tagName === 'TEXTAREA') {
        return;
    }
    const ta = document.createElement('textarea');
    ta.id = 'chat-input';
    ta.rows = 1;
    ta.className = 'zep-chat-input';
    if (input.maxLength >= 0) {
        ta.maxLength = input.maxLength;
    }
    if (input.placeholder) {
        ta.placeholder = input.placeholder;
    }
    ta.value = input.value;
    for (const attr of input.attributes) {
        if (attr.name.startsWith('data-')) {
            ta.setAttribute(attr.name, attr.value);
        }
    }
    input.replaceWith(ta);
}

function mountChatUi() {
    upgradeChatInputForZep();
    const chat = document.getElementById('chat-container');
    const sendBtn = document.getElementById('chat-send-btn');
    const deskMount = document.getElementById('zep-chat-body-mount');
    const sheetMount = document.getElementById('zep-chat-sheet-mount');
    const mobileInputMount = document.getElementById('zep-mobile-input-mount');
    const inputRow = document.getElementById('chat-input-container');
    if (!chat) {
        return;
    }
    chat.classList.add('zep-chat-mounted');
    const messages = document.getElementById('chat-messages');
    messages?.classList.add('zep-msglist');

    const mq = window.matchMedia('(min-width: 900px)');
    const layout = () => {
        if (mq.matches) {
            if (deskMount) {
                deskMount.appendChild(chat);
                if (inputRow) {
                    deskMount.appendChild(inputRow);
                }
            }
            chat.style.display = '';
        } else {
            if (sheetMount) {
                sheetMount.appendChild(chat);
            }
            if (mobileInputMount && inputRow) {
                mobileInputMount.replaceChildren(inputRow);
            }
        }
    };
    mq.addEventListener('change', layout);
    layout();

    document.getElementById('zep-mobile-send')?.addEventListener('click', () => sendBtn?.click());

    const chatInput = document.getElementById('chat-input');
    chatInput?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey && !mq.matches) {
            e.preventDefault();
            sendBtn?.click();
        }
    });
}

function wireLegacyButtons() {
    const root = document.getElementById('zep-ui-root');
    if (!root) {
        return;
    }
    root.addEventListener('click', (e) => {
        const el = e.target.closest('[data-zep-legacy]');
        if (!el) {
            return;
        }
        const key = el.getAttribute('data-zep-legacy');
        if (!key) {
            return;
        }
        e.preventDefault();
        triggerLegacy(key);
    });
}

/**
 * @param {string} key
 */
function triggerLegacy(key) {
    if (key === 'react') {
        showZepToast('リアクションを送りました');
        return;
    }
    if (key === 'share') {
        document.getElementById('video-btn')?.click();
        const screenTab = document.querySelector('#video-modal input[value="screen"]');
        screenTab?.click();
        return;
    }
    if (key === 'settings') {
        openSettingsSheet();
        return;
    }
    const id = LEGACY_MAP[key];
    if (id) {
        document.getElementById(id)?.click();
    }
}

function wireSettingsOpen() {
    document.getElementById('settings-btn')?.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopImmediatePropagation();
        openSettingsSheet();
    }, true);
    document.getElementById('settings-close-btn')?.addEventListener('click', () => {
        closeZepSheet();
    });
}

function openSettingsSheet() {
    const modal = document.getElementById('settings-modal');
    modal?.classList.add('visible');
    openZepSheet('settings');
}

function watchPlayerList() {
    const list = document.getElementById('player-list');
    if (!list) {
        return;
    }
    const obs = new MutationObserver(() => mountPlayerListMirror(list));
    obs.observe(list, { childList: true, subtree: true });
    mountPlayerListMirror(list);
}

function syncPlayerCounts() {
    const n = document.getElementById('player-count')?.textContent?.trim() ?? '0';
    document.querySelectorAll('[data-zep-player-count]').forEach((el) => {
        el.textContent = n;
    });
}

function watchProMode() {
    const toggle = document.getElementById('proModeToggle');
    if (!toggle) {
        return;
    }
    const apply = () => {
        document.body.classList.toggle('zep-pro-mode', toggle.checked);
        if (toggle.checked) {
            setChatDeskOpen(false);
        }
    };
    toggle.addEventListener('change', apply);
    apply();
}

function exposeAdminSync() {
    const adminBtn = document.getElementById('admin-menu-btn');
    if (!adminBtn) {
        return;
    }
    const obs = new MutationObserver(() => {
        syncAdminMenuRow(adminBtn.style.display !== 'none');
    });
    obs.observe(adminBtn, { attributes: true, attributeFilter: ['style'] });
    syncAdminMenuRow(adminBtn.style.display !== 'none');
}