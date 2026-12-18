// public/js/tenant-zep-ui-shell.js — ZEP chrome DOM, sheets, toast
import { renderZepIcon } from './zep-icons.js';

/** @typedef {'menu'|'settings'|'people'|'chat'|'notice'|'invite'|'apps'|'profile'} SheetId */

let rootEl = null;
let scrimEl = null;
let toastEl = null;
let openSheetId = null;
let chatDeskOpen = true;
let onSheetChange = null;
let onChatDeskToggle = null;

const STUB_MSG = 'この機能は準備中です（実装予定を参照）';

/**
 * @param {{ onSheetChange?: (id: SheetId|null) => void, onChatDeskToggle?: (open: boolean) => void }} hooks
 */
export function initZepUiShell(hooks = {}) {
    onSheetChange = hooks.onSheetChange ?? null;
    onChatDeskToggle = hooks.onChatDeskToggle ?? null;
    rootEl = document.getElementById('zep-ui-root');
    if (!rootEl) {
        return;
    }
    document.body.classList.add('zep-ui-enabled', 'zep-entry-themed');
    rootEl.innerHTML = buildChromeHtml();
    scrimEl = rootEl.querySelector('.scrim');
    toastEl = rootEl.querySelector('.toast');
    wireChromeEvents();
    document.addEventListener('keydown', onKeyDown);
    syncAdminMenuRow();
    mountSettingsModal();
}

/** @returns {HTMLElement|null} */
export function getZepRoot() {
    return rootEl;
}

/** @param {string} message */
export function showZepToast(message) {
    if (!toastEl) {
        return;
    }
    toastEl.textContent = message;
    toastEl.classList.add('on');
    window.clearTimeout(showZepToast._t);
    showZepToast._t = window.setTimeout(() => toastEl?.classList.remove('on'), 2200);
}

/** @param {SheetId|null} id */
export function openZepSheet(id) {
    if (!rootEl) {
        return;
    }
    openSheetId = id;
    rootEl.querySelectorAll('.sheet').forEach((sheet) => {
        const sid = sheet.getAttribute('data-sheet');
        const isOn = sid === id;
        sheet.classList.toggle('on', isOn);
        sheet.setAttribute('aria-hidden', isOn ? 'false' : 'true');
    });
    scrimEl?.classList.toggle('on', Boolean(id));
    onSheetChange?.(id);
}

export function closeZepSheet() {
    openZepSheet(null);
    document.getElementById('settings-modal')?.classList.remove('visible');
}

export function isChatDeskOpen() {
    return chatDeskOpen;
}

/**
 * @param {boolean} open
 */
export function setChatDeskOpen(open) {
    chatDeskOpen = open;
    const desk = rootEl?.querySelector('.chat-desk');
    desk?.classList.toggle('zep-hidden-desk', !open);
    rootEl?.querySelector('[data-zep-action="toggle-chat-desk"]')?.classList.toggle('on', open);
    onChatDeskToggle?.(open);
}

/**
 * @param {boolean} isAdmin
 */
/**
 * ZEP プロフィールボタン（dtop .ava / rail .me / モバイル avatar-btn）とプロフィールシートへサムネイルを反映する。
 * @param {string} url
 */
export function setZepProfileAvatarUrl(url) {
    if (!rootEl) {
        return;
    }
    const thumb = String(url || '').trim();
    const buttonSelectors = ['.dtop .ava', '.rail .me', '.topbar .avatar-btn'];
    for (const selector of buttonSelectors) {
        rootEl.querySelectorAll(selector).forEach((btn) => {
            applyZepAvatarThumbToEl(/** @type {HTMLElement} */ (btn), thumb);
        });
    }
    const profileAva = rootEl.querySelector('[data-zep-profile-ava]');
    if (profileAva) {
        applyZepAvatarThumbToEl(/** @type {HTMLElement} */ (profileAva), thumb);
    }
}

/**
 * @param {HTMLElement} host
 * @param {string} thumb
 */
function applyZepAvatarThumbToEl(host, thumb) {
    let img = host.querySelector('img');
    if (!thumb) {
        img?.remove();
        return;
    }
    if (!img) {
        img = document.createElement('img');
        img.alt = '';
        img.decoding = 'async';
        host.appendChild(img);
    }
    if (img.getAttribute('src') !== thumb) {
        img.setAttribute('src', thumb);
    }
}

export function syncAdminMenuRow(isAdmin = false) {
    const adminBtn = rootEl?.querySelector('[data-zep-action="admin"]');
    const menuAdmin = rootEl?.querySelector('[data-zep-menu="admin"]');
    const dockAdmin = rootEl?.querySelector('[data-zep-admin-dock]');
    if (adminBtn) {
        adminBtn.hidden = !isAdmin;
    }
    if (menuAdmin) {
        menuAdmin.hidden = !isAdmin;
    }
    if (dockAdmin) {
        dockAdmin.hidden = !isAdmin;
    }
}

/**
 * @param {HTMLElement} playerListEl
 */
export function mountPlayerListMirror(playerListEl) {
    const mount = rootEl?.querySelector('#zep-participants-list');
    if (!mount || !playerListEl) {
        return;
    }
    const clone = playerListEl.cloneNode(true);
    clone.id = 'zep-participants-mirror';
    mount.replaceChildren(clone);
}

function mountSettingsModal() {
    const settingsModal = document.getElementById('settings-modal');
    const mount = rootEl?.querySelector('#zep-settings-mount');
    if (!settingsModal || !mount) {
        return;
    }
    mount.appendChild(settingsModal);
}

function onKeyDown(e) {
    if (e.key === 'Escape') {
        closeZepSheet();
    }
}

function wireChromeEvents() {
    rootEl?.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-zep-action]');
        if (!btn) {
            return;
        }
        const action = btn.getAttribute('data-zep-action');
        if (!action) {
            return;
        }
        e.preventDefault();
        handleAction(action, btn);
    });

    rootEl?.addEventListener('click', (e) => {
        const menu = e.target.closest('[data-zep-menu]');
        if (!menu) {
            return;
        }
        const key = menu.getAttribute('data-zep-menu');
        if (!key) {
            return;
        }
        e.preventDefault();
        handleMenu(key);
    });

    scrimEl?.addEventListener('click', () => closeZepSheet());

    rootEl?.querySelectorAll('[data-zep-stub]').forEach((el) => {
        el.addEventListener('click', (e) => {
            e.preventDefault();
            showZepToast(STUB_MSG);
        });
    });

    rootEl?.querySelectorAll('.chat-tabs .tab').forEach((tab) => {
        tab.addEventListener('click', () => {
            const kind = tab.getAttribute('data-chat-tab');
            if (kind === 'dm' || kind === 'ai') {
                showZepToast(STUB_MSG);
            }
        });
    });
}

/**
 * @param {string} action
 * @param {HTMLElement} btn
 */
function handleAction(action, btn) {
    switch (action) {
        case 'open-menu':
            openZepSheet('menu');
            break;
        case 'open-settings':
            document.getElementById('settings-modal')?.classList.add('visible');
            openZepSheet('settings');
            break;
        case 'open-people':
            openZepSheet('people');
            break;
        case 'open-chat-sheet':
            openZepSheet('chat');
            break;
        case 'open-notice':
            openZepSheet('notice');
            break;
        case 'open-invite':
            openZepSheet('invite');
            break;
        case 'open-apps':
            openZepSheet('apps');
            break;
        case 'open-profile':
            openZepSheet('profile');
            break;
        case 'toggle-chat-desk':
            setChatDeskOpen(!chatDeskOpen);
            break;
        default:
            break;
    }
    btn.dispatchEvent(new CustomEvent('zep-action', { bubbles: true, detail: { action } }));
}

/** @param {string} key */
function handleMenu(key) {
    const map = {
        map: null,
        people: 'people',
        apps: 'apps',
        invite: 'invite',
        settings: 'settings',
        notice: 'notice',
        speaker: 'legacy-speaker',
        captions: 'legacy-captions',
        stamp: 'legacy-stamp',
        exit: 'legacy-exit',
        admin: 'legacy-admin',
    };
    const target = map[key];
    if (target === null) {
        closeZepSheet();
        return;
    }
    if (['speaker', 'captions', 'stamp', 'exit', 'admin'].includes(key)) {
        closeZepSheet();
        const idMap = { exit: 'logout', admin: 'admin-menu' };
        const id = idMap[key] ?? key;
        document.getElementById(`${id}-btn`)?.click();
        return;
    }
    if (target) {
        openZepSheet(/** @type {SheetId} */ (target));
    }
}

function icon(name, size = 22) {
    return renderZepIcon(name, size, '');
}

function buildChromeHtml() {
    const dockButtons = [
        ['mic', 'mic', 'マイク'],
        ['cam', 'cam', 'カメラ'],
        ['share', 'screen', '画面共有'],
        ['speaker', 'speaker', 'スピーカー'],
        ['captions', 'info', '字幕'],
        ['stamp', 'emoji', 'スタンプ'],
        ['react', 'emoji', 'リアクション'],
        ['settings', 'gear', '設定'],
        ['admin', 'people', '管理者'],
        ['exit', 'exit', '退出'],
    ];

    const dockHtml = dockButtons.map(([action, ic, label]) => `
      <button type="button" class="dbtn" data-zep-legacy="${action}" aria-label="${label}" ${action === 'admin' ? 'hidden data-zep-admin-dock' : ''}>
        <span style="display:flex;flex-direction:column;align-items:center;gap:2px">
          ${icon(ic, 22)}
          <span class="dlabel">${label}</span>
        </span>
      </button>`).join('');

    return `
<div class="app zep-chrome">
  <div class="stage" aria-hidden="true"></div>

  <aside class="rail zep-desktop-only">
    <div class="top">
      <button type="button" class="zbtn" data-zep-action="open-menu" aria-label="メニュー">${icon('menu')}</button>
      <div class="rail-div"></div>
      <button type="button" class="zbtn on" aria-label="マップ">${icon('map')}</button>
      <button type="button" class="zbtn" data-zep-action="open-apps" aria-label="アプリ">${icon('apps')}</button>
      <button type="button" class="zbtn on" data-zep-action="toggle-chat-desk" aria-label="チャット">${icon('chat')}</button>
    </div>
    <div class="bot">
      <button type="button" class="zbtn" data-zep-legacy="help" aria-label="ヘルプ">${icon('info')}</button>
      <button type="button" class="zbtn" data-zep-action="open-settings" aria-label="設定">${icon('gear')}</button>
      <div class="rail-div"></div>
      <button type="button" class="me" data-zep-action="open-profile" aria-label="プロフィール"></button>
    </div>
  </aside>

  <div class="dtop zep-desktop-only">
    <button type="button" class="pill" aria-label="ロケーション">${icon('map', 20)}</button>
    <button type="button" class="pill" data-zep-action="open-notice" aria-label="通知">${icon('bell', 20)}<span class="badge"></span></button>
    <div class="pill pill-count">
      <button type="button" class="inner" data-zep-action="open-people">${icon('people', 20)} <span data-zep-player-count>0</span></button>
      <button type="button" class="invite" data-zep-stub>招待</button>
    </div>
    <button type="button" class="ava" data-zep-action="open-profile" aria-label="プロフィール"></button>
  </div>

  <section class="chat-desk zep-desktop-only" id="zep-chat-desk-mount">
    <div class="chat-head">
      <b>チャット</b>
      <span class="sp"></span>
      <button type="button" class="mini" data-zep-action="toggle-chat-desk" title="閉じる">${icon('close', 15)}</button>
    </div>
    <div class="chat-tabs">
      <button type="button" class="tab on" data-chat-tab="all">全体</button>
      <button type="button" class="tab" data-chat-tab="dm">プライベート</button>
      <button type="button" class="tab ai" data-chat-tab="ai">${icon('sparkle', 13)} AI</button>
    </div>
    <div id="zep-chat-body-mount"></div>
  </section>

  <div class="ddock zep-desktop-only" aria-label="コントロール">${dockHtml}</div>

  <header class="topbar zep-mobile-only">
    <div class="tb-left">
      <button type="button" class="ibtn tb-ico tb-white" data-zep-action="open-menu">${icon('menu', 20)}</button>
      <div class="rtc-pill">
        <button type="button" data-zep-legacy="mic">${icon('mic', 20)}</button>
        <button type="button" data-zep-legacy="cam">${icon('cam', 20)}</button>
      </div>
      <button type="button" class="ibtn tb-ico tb-white" data-zep-action="open-chat-sheet">${icon('chat', 20)}</button>
    </div>
    <div class="tb-right">
      <button type="button" class="ibtn tb-ico tb-white" data-zep-action="open-notice">${icon('bell', 20)}</button>
      <button type="button" class="ibtn tb-count" data-zep-action="open-people">${icon('people', 19)} <span data-zep-player-count>0</span></button>
      <button type="button" class="avatar-btn" data-zep-action="open-profile"></button>
    </div>
  </header>

  <div class="chatbar zep-mobile-only" aria-label="チャット入力">
    <button type="button" class="ibtn ico" data-zep-action="open-apps">${icon('plus', 20)}</button>
    <button type="button" class="ibtn ico" data-zep-action="open-chat-sheet">${icon('chat', 20)}</button>
    <div class="input" id="zep-mobile-input-mount"></div>
    <button type="button" class="ibtn ico" id="zep-mobile-send" aria-label="送信">${icon('sendUp', 21)}</button>
  </div>

  <div id="zep-sheets">
    <div class="scrim"></div>
    ${sheet('menu', 'menu-sheet', menuSheetBody())}
    ${sheet('settings', 'settings-sheet', '<div id="zep-settings-mount"></div>')}
    ${sheet('people', 'people-sheet', '<div class="row-list" id="zep-participants-list"></div>')}
    ${sheet('chat', 'chat-sheet', '<div id="zep-chat-sheet-mount"></div>')}
    ${sheet('notice', 'people-sheet', noticeSheetBody())}
    ${sheet('invite', 'people-sheet', inviteStubBody())}
    ${sheet('apps', 'people-sheet', appsStubBody())}
    ${sheet('profile', 'people-sheet', profileStubBody())}
  </div>

</div>`;
}

const SHEET_TITLES = {
    menu: 'メニュー',
    settings: '設定',
    people: '参加者',
    chat: 'チャット',
    notice: '通知',
    invite: '招待',
    apps: 'アプリ',
    profile: 'プロフィール',
};

function sheet(id, className, body) {
    const title = SHEET_TITLES[id] || id;
    return `
<section class="sheet ${className}" data-sheet="${id}" aria-hidden="true" role="dialog">
  <div class="sheet-head">
    <h2>${title}</h2>
    <span class="grow"></span>
    <button type="button" class="sheet-close" data-zep-action="close-sheet" aria-label="閉じる">${icon('close', 18)}</button>
  </div>
  ${body}
</section>`;
}

function menuSheetBody() {
    const rows = [
        ['map', 'map', 'マップ', ''],
        ['people', 'peopleOutline', '参加者', ''],
        ['apps', 'apps', 'アプリ', 'サイドアプリ'],
        ['invite', 'invite', '招待', ''],
        ['settings', 'gear', '設定', ''],
        ['notice', 'bell', '通知', ''],
        ['speaker', 'speaker', 'スピーカー', 'ミュート'],
        ['captions', 'info', '字幕', 'ON/OFF'],
        ['stamp', 'emoji', 'スタンプ', ''],
        ['exit', 'exit', '退出', ''],
        ['admin', 'people', '管理者', '', true],
    ];
    return `<div class="row-list">${rows.map(([key, ic, label, sub, admin]) => `
      <button type="button" class="menu-item" data-zep-menu="${key}" ${admin ? 'hidden' : ''}>
        <span class="lead">${icon(ic, 21)}</span>
        <span class="tx">${label}${sub ? `<small>${sub}</small>` : ''}</span>
      </button>`).join('')}</div>`;
}

function noticeSheetBody() {
    return '<div class="row-list"><p class="hint" style="padding:14px">通知一覧（準備中）</p></div>';
}

function inviteStubBody() {
    return '<div class="invite-body"><p class="hint">招待リンク（準備中）</p><button type="button" class="btn2 primary" data-zep-stub>コピー</button></div>';
}

function appsStubBody() {
    return '<div class="row-list"><button type="button" class="set-row" data-zep-stub><span class="tx"><b>ホワイトボード</b><small>準備中</small></span></button></div>';
}

function profileStubBody() {
    return `<div class="row-list" style="padding:14px;display:flex;align-items:center;gap:12px">
  <span data-zep-profile-ava aria-hidden="true"></span>
  <p class="hint" style="margin:0">プロフィール（表示名は設定で変更）</p>
</div>`;
}

// close sheet buttons
document.addEventListener('click', (e) => {
    if (e.target.closest('[data-zep-action="close-sheet"]')) {
        closeZepSheet();
    }
});