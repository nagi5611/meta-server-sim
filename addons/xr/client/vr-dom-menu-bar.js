// addons/xr/client/vr-dom-menu-bar.js — VR クイックメニュー（PC ZEP ドック同等の DOM アイコン）

import { renderZepIcon } from '/js/zep-icons.js';

/** @typedef {{ id: string; icon: string; label: string; adminOnly?: boolean }} VrDomMenuItem */

const MENU_ITEMS = /** @type {VrDomMenuItem[]} */ ([
    { id: 'admin', icon: 'people', label: '管理者', adminOnly: true },
    { id: 'mic', icon: 'mic', label: 'マイク' },
    { id: 'speaker', icon: 'speaker', label: 'スピーカー' },
    { id: 'chat', icon: 'chat', label: 'チャット' },
    { id: 'stamp', icon: 'emoji', label: 'スタンプ' },
    { id: 'help', icon: 'info', label: 'ヘルプ' },
    { id: 'restart', icon: '__restart', label: 'リスタート' },
    { id: 'settings', icon: 'gear', label: '設定' },
    { id: 'logout', icon: 'exit', label: '退出' },
]);

/**
 * Y ボタンで表示する下部 DOM メニュー（dom-overlay 上でクリック可能）
 */
export class VrDomMenuBar {
    /**
     * @param {object} opts
     * @param {HTMLElement|null} opts.overlayRoot
     * @param {(actionId: string) => void} opts.onAction
     */
    constructor({ overlayRoot, onAction }) {
        this.onAction = onAction;
        this.root = overlayRoot || document.getElementById('immersive-overlay-root') || document.body;
        /** @type {Map<string, HTMLButtonElement>} */
        this._buttons = new Map();

        this.el = document.createElement('nav');
        this.el.id = 'vr-dom-quick-menu-bar';
        this.el.className = 'vr-dom-quick-menu-bar';
        this.el.setAttribute('aria-label', 'VR メニュー');
        this.el.hidden = true;
        this.el.setAttribute('aria-hidden', 'true');

        for (const item of MENU_ITEMS) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'vr-dom-menu-btn';
            btn.dataset.vrMenuAction = item.id;
            if (item.adminOnly) {
                btn.hidden = true;
                btn.dataset.vrAdminOnly = '1';
            }
            btn.setAttribute('aria-label', item.label);
            btn.innerHTML = `<span class="vr-dom-menu-btn-inner">${this._iconMarkup(item)}<span class="vr-dom-menu-label">${item.label}</span></span>`;

            const handleActivate = (e) => {
                e.preventDefault();
                e.stopPropagation();
                this.onAction(item.id);
            };
            btn.addEventListener('click', handleActivate);

            this.el.appendChild(btn);
            this._buttons.set(item.id, btn);
        }

        this.el.addEventListener('click', (e) => e.stopPropagation());
        this.root.appendChild(this.el);
    }

    /**
     * @param {VrDomMenuItem} item
     * @returns {string}
     */
    _iconMarkup(item) {
        if (item.icon === '__restart') {
            const legacy = document.getElementById('restart-world-btn');
            const iconEl = legacy?.querySelector('.icon, i, svg');
            if (iconEl) {
                return `<span class="vr-dom-menu-icon vr-dom-menu-icon-legacy" aria-hidden="true">${iconEl.outerHTML}</span>`;
            }
        }
        return `<span class="vr-dom-menu-icon" aria-hidden="true">${renderZepIcon(item.icon, 22)}</span>`;
    }

    /** @param {boolean} visible */
    setVisible(visible) {
        this.el.hidden = !visible;
        this.el.setAttribute('aria-hidden', visible ? 'false' : 'true');
        this.el.classList.toggle('is-visible', visible);
    }

    /** @param {boolean} show */
    syncAdminVisibility(show) {
        for (const btn of this._buttons.values()) {
            if (btn.dataset.vrAdminOnly === '1') {
                btn.hidden = !show;
            }
        }
    }

    /**
     * @param {boolean} micMuted
     * @param {boolean} speakerMuted
     */
    syncToggleStates(micMuted, speakerMuted) {
        const micBtn = this._buttons.get('mic');
        const spkBtn = this._buttons.get('speaker');
        if (micBtn) {
            micBtn.classList.toggle('muted', micMuted);
            micBtn.classList.toggle('on', !micMuted);
            const iconWrap = micBtn.querySelector('.vr-dom-menu-icon');
            if (iconWrap) {
                iconWrap.innerHTML = renderZepIcon(micMuted ? 'micOff' : 'mic', 22);
            }
        }
        if (spkBtn) {
            spkBtn.classList.toggle('muted', speakerMuted);
            spkBtn.classList.toggle('on', !speakerMuted);
        }
    }

    dispose() {
        this.el.remove();
        this._buttons.clear();
    }
}