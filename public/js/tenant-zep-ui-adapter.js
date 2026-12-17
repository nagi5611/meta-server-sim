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

function mountChatUi() {
    const chat = document.getElementById('chat-container');
    const input = document.getElementById('chat-input');
    const sendBtn = document.getElementById('chat-send-btn');
    const deskMount = document.getElementById('zep-chat-body-mount');
    const sheetMount = document.getElementById('zep-chat-sheet-mount');
    const mobileInputMount = document.getElementById('zep-mobile-input-mount');
    const inputRow = document.getElementById('chat-input-container');
    if (!chat) {
        return;
    }
    chat.classList.add('zep-chat-mounted');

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