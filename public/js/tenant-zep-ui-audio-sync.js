// public/js/tenant-zep-ui-audio-sync.js — ZEP ドック／モバイル RTC とレガシー音声ミュート状態の同期
import { renderZepIcon } from './zep-icons.js';

/** @typedef {'mic'|'speaker'} AudioKind */

const SELECTORS = {
    mic: {
        legacy: '#mic-btn',
        legacyIcon: '#mic-icon',
        zep: '[data-zep-legacy="mic"]',
        iconOn: 'mic',
        iconOff: 'micOff',
        labelOn: 'マイク（オン）',
        labelMuted: 'マイク（ミュート）',
    },
    speaker: {
        legacy: '#speaker-btn',
        legacyIcon: '#speaker-icon',
        zep: '[data-zep-legacy="speaker"]',
        iconOn: 'speaker',
        iconOff: 'speaker',
        labelOn: 'スピーカー（オン）',
        labelMuted: 'スピーカー（ミュート）',
    },
};

/** @type {number | undefined} */
let syncTimer;

/**
 * MenuManager 相当からミュート状態を読み、ZEP ボタンへ反映する。
 * @param {{ isMicMuted?: boolean; isSpeakerMuted?: boolean; getMicMuted?: () => boolean; getSpeakerMuted?: () => boolean } | null | undefined} [menu]
 */
export function syncZepAudioMuteFromMenu(menu) {
    const micMuted = readMicMuted(menu);
    const speakerMuted = readSpeakerMuted(menu);
    applyZepAudioMuteVisuals('mic', micMuted);
    applyZepAudioMuteVisuals('speaker', speakerMuted);
}

/**
 * ZEP UI 起動後にレガシー音声ボタンと MenuManager の変更を監視する。
 */
export function initZepAudioMuteSync() {
    wirePreviewMuteToggles();
    for (const kind of /** @type {AudioKind[]} */ (['mic', 'speaker'])) {
        const legacy = document.querySelector(SELECTORS[kind].legacy);
        if (!legacy) {
            continue;
        }
        const obs = new MutationObserver(() => {
            scheduleZepAudioMuteSync();
        });
        obs.observe(legacy, {
            attributes: true,
            attributeFilter: ['class', 'aria-pressed', 'title', 'data-audio-muted'],
        });
        const icon = document.querySelector(SELECTORS[kind].legacyIcon);
        if (icon) {
            obs.observe(icon, { attributes: true, childList: true, subtree: true });
        }
    }
    document.addEventListener(
        'click',
        (e) => {
            const t = e.target;
            if (!(t instanceof Element)) {
                return;
            }
            if (t.closest('#mic-btn, #speaker-btn')) {
                scheduleZepAudioMuteSync(80);
            }
        },
        true,
    );
    scheduleZepAudioMuteSync();
    let polls = 0;
    const poll = window.setInterval(() => {
        syncZepAudioMuteFromMenu(resolveMenuManager());
        polls += 1;
        if (polls >= 120) {
            window.clearInterval(poll);
        }
    }, 500);
}

/**
 * プレビュー HTML 用: レガシーボタンクリックで data-audio-muted をトグル（MenuManager なし）。
 */
function wirePreviewMuteToggles() {
    if (!/\/zep-ui-preview\.html$/i.test(window.location.pathname)) {
        return;
    }
    for (const kind of /** @type {AudioKind[]} */ (['mic', 'speaker'])) {
        const btn = document.querySelector(SELECTORS[kind].legacy);
        if (!btn) {
            continue;
        }
        if (!btn.hasAttribute('data-audio-muted')) {
            btn.setAttribute('data-audio-muted', '1');
        }
        btn.addEventListener('click', () => {
            const muted = btn.getAttribute('data-audio-muted') === '1';
            btn.setAttribute('data-audio-muted', muted ? '0' : '1');
            scheduleZepAudioMuteSync(0);
        });
    }
}

/**
 * @param {number} [delayMs]
 */
function scheduleZepAudioMuteSync(delayMs = 0) {
    if (syncTimer) {
        window.clearTimeout(syncTimer);
    }
    syncTimer = window.setTimeout(() => {
        syncTimer = undefined;
        syncZepAudioMuteFromMenu(resolveMenuManager());
    }, delayMs);
}

/**
 * @returns {object | null}
 */
function resolveMenuManager() {
    try {
        const app = window.__tenantE2E?.getMetaverseApp?.();
        if (app?.menuManager) {
            return app.menuManager;
        }
    } catch {
        /* ignore */
    }
    return null;
}

/**
 * @param {{ isMicMuted?: boolean; getMicMuted?: () => boolean } | null | undefined} menu
 * @returns {boolean}
 */
function readMicMuted(menu) {
    if (menu) {
        if (typeof menu.getMicMuted === 'function') {
            return Boolean(menu.getMicMuted());
        }
        if (typeof menu.isMicMuted === 'boolean') {
            return menu.isMicMuted;
        }
    }
    return inferLegacyMuted('mic');
}

/**
 * @param {{ isSpeakerMuted?: boolean; getSpeakerMuted?: () => boolean } | null | undefined} menu
 * @returns {boolean}
 */
function readSpeakerMuted(menu) {
    if (menu) {
        if (typeof menu.getSpeakerMuted === 'function') {
            return Boolean(menu.getSpeakerMuted());
        }
        if (typeof menu.isSpeakerMuted === 'boolean') {
            return menu.isSpeakerMuted;
        }
    }
    return inferLegacyMuted('speaker');
}

/**
 * @param {AudioKind} kind
 * @returns {boolean}
 */
function inferLegacyMuted(kind) {
    const btn = document.querySelector(SELECTORS[kind].legacy);
    if (!btn) {
        return kind === 'mic';
    }
    const dataMuted = btn.getAttribute('data-audio-muted');
    if (dataMuted === '1') {
        return true;
    }
    if (dataMuted === '0') {
        return false;
    }
    if (btn.classList.contains('muted')) {
        return true;
    }
    const pressed = btn.getAttribute('aria-pressed');
    if (pressed === 'true') {
        return false;
    }
    if (pressed === 'false') {
        return true;
    }
    const path = btn.querySelector('svg path')?.getAttribute('d') ?? '';
    if (kind === 'mic') {
        if (path.includes('4.27') || path.includes('L3 4.27')) {
            return true;
        }
        if (path.startsWith('M12 2a4')) {
            return false;
        }
    }
    if (kind === 'speaker') {
        if (path.includes('L2.707') || path.includes('2.707 3.707')) {
            return true;
        }
    }
    return kind === 'mic';
}

/**
 * @param {AudioKind} kind
 * @param {boolean} muted
 */
function applyZepAudioMuteVisuals(kind, muted) {
    const cfg = SELECTORS[kind];
    const iconName = muted ? cfg.iconOff : cfg.iconOn;
    const label = muted ? cfg.labelMuted : cfg.labelOn;
    document.querySelectorAll(cfg.zep).forEach((btn) => {
        if (!(btn instanceof HTMLElement)) {
            return;
        }
        btn.classList.toggle('muted', muted);
        btn.setAttribute('aria-pressed', muted ? 'false' : 'true');
        btn.setAttribute('aria-label', label);
        let wrap = btn.querySelector('.zep-audio-icon');
        if (!wrap) {
            wrap = document.createElement('span');
            wrap.className = 'zep-audio-icon';
            const existingSvg = btn.querySelector(':scope svg.zep-icon');
            const insertParent = existingSvg?.parentElement ?? btn;
            if (existingSvg) {
                existingSvg.replaceWith(wrap);
            } else {
                insertParent.insertBefore(wrap, insertParent.firstChild);
            }
        }
        wrap.innerHTML = renderZepIcon(iconName, btn.classList.contains('dbtn') ? 22 : 20, '');
        if (kind === 'speaker' && muted) {
            wrap.classList.add('zep-audio-slash');
        } else {
            wrap.classList.remove('zep-audio-slash');
        }
    });
}