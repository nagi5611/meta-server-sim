// addons/webxr-vr/client/vr-ui-helpers.js — three-mesh-ui 共通スタイル

import * as THREE from 'three';
import ThreeMeshUI from 'three-mesh-ui';
import { t } from './sim-platform-esm.js';

/** addons-client 直配信向け（import.meta.url 基準） */
export const FONT_JSON = new URL('./assets/font-msdf/Roboto-msdf.json', import.meta.url).href;
export const FONT_TEXTURE = new URL('./assets/font-msdf/Roboto-msdf.png', import.meta.url).href;

/** @type {'unknown'|'ok'|'fail'} */
let fontProbeStatus = 'unknown';

/**
 * MSDF フォントの取得可否を検査
 * @returns {Promise<'ok'|'fail'>}
 */
export async function probeFontAssets() {
    if (fontProbeStatus === 'ok' || fontProbeStatus === 'fail') {
        return fontProbeStatus;
    }
    try {
        const res = await fetch(FONT_JSON, { method: 'HEAD' });
        fontProbeStatus = res.ok ? 'ok' : 'fail';
    } catch {
        fontProbeStatus = 'fail';
    }
    return fontProbeStatus;
}

/** @typedef {'admin'|'mic'|'speaker'|'chat'|'stamp'|'help'|'restart'|'settings'|'logout'|'close'|'confirm-yes'|'confirm-no'|'chat-send'|'chat-input'|'settings-prev'|'settings-next'|'lang-ja'|'lang-en'|'lang-zh'|'lang-ko'|'lang-zh-tw'|'admin-invisible'|'admin-fly'|'admin-speed'|'stamp-emoji'} VrMenuActionId */

export const VR_UI_COLORS = {
    bg: 0x1a1f28,
    bgHover: 0x2a3548,
    bgActive: 0x0288d1,
    bgMuted: 0x2a2e36,
    text: 0xe8f4fc,
    muted: 0x8899aa,
    danger: 0xc62828,
};

/**
 * MSDF フォントオプション
 * @returns {{ fontFamily: string, fontTexture: string }}
 */
export function getFontOpts() {
    return { fontFamily: FONT_JSON, fontTexture: FONT_TEXTURE };
}

/** three-mesh-ui interactive_button.js と同じ立体押し込み（offset） */
const BUTTON_IDLE_OFFSET = 0.022;
const BUTTON_HOVER_OFFSET = 0.03;
const BUTTON_SELECTED_OFFSET = 0.014;

/**
 * three-mesh-ui ボタン Block（setupState: idle / hovered / selected）
 * @param {object} opts
 * @param {number} opts.width
 * @param {number} opts.height
 * @param {string} opts.label
 * @param {string} opts.actionId
 * @param {string} [opts.actionPayload]
 * @param {number} [opts.idleBg]
 * @returns {import('three-mesh-ui').Block}
 */
export function createMenuButton({
    width,
    height,
    label,
    actionId,
    actionPayload = '',
    idleBg = VR_UI_COLORS.bg,
}) {
    const block = new ThreeMeshUI.Block({
        width,
        height,
        justifyContent: 'center',
        alignItems: 'center',
        margin: 0.012,
        borderRadius: 0.04,
        borderWidth: 0.0045,
        borderColor: new THREE.Color(0x4a5f7a),
        borderOpacity: 1,
        backgroundColor: new THREE.Color(idleBg),
        backgroundOpacity: 0.92,
        fontSize: 0.032,
        fontColor: new THREE.Color(VR_UI_COLORS.text),
        offset: BUTTON_IDLE_OFFSET,
        ...getFontOpts(),
    });
    block.userData.vrMenuAction = actionId;
    if (actionPayload) block.userData.vrActionPayload = actionPayload;

    const text = new ThreeMeshUI.Text({
        content: label,
        fontSize: 0.032,
        color: new THREE.Color(VR_UI_COLORS.text),
    });
    block.add(text);
    block.userData.vrLabelText = text;

    block.setupState({
        state: 'idle',
        attributes: {
            offset: BUTTON_IDLE_OFFSET,
            backgroundColor: new THREE.Color(idleBg),
            backgroundOpacity: 0.92,
            fontColor: new THREE.Color(VR_UI_COLORS.text),
        },
    });
    block.setupState({
        state: 'hovered',
        attributes: {
            offset: BUTTON_HOVER_OFFSET,
            backgroundColor: new THREE.Color(VR_UI_COLORS.bgHover),
            backgroundOpacity: 1,
            fontColor: new THREE.Color(0xffffff),
            borderColor: new THREE.Color(0x6fa8ff),
        },
    });
    block.setupState({
        state: 'selected',
        attributes: {
            offset: BUTTON_SELECTED_OFFSET,
            backgroundColor: new THREE.Color(VR_UI_COLORS.bgActive),
            backgroundOpacity: 1,
            fontColor: new THREE.Color(0xffffff),
            borderColor: new THREE.Color(0x81d4fa),
        },
    });
    block.setState('idle');

    return block;
}

/**
 * トグル系ボタンの idle 見た目を更新（マイク / スピーカー）
 * @param {import('three-mesh-ui').Block} btn
 * @param {boolean} active
 */
export function applyToggleButtonIdleAppearance(btn, active) {
    if (!btn?.states?.idle) return;
    const bg = active ? VR_UI_COLORS.bgActive : VR_UI_COLORS.bgMuted;
    btn.states.idle.attributes.backgroundColor = new THREE.Color(bg);
    const st = btn.currentState || 'idle';
    if (st === 'idle') btn.setState('idle');
}

/**
 * パネル用コンテナ Block
 * @param {object} opts
 * @param {number} opts.width
 * @param {number} opts.height
 * @returns {import('three-mesh-ui').Block}
 */
export function createPanelContainer({ width, height }) {
    const panel = new ThreeMeshUI.Block({
        width,
        height,
        padding: 0.06,
        backgroundColor: new THREE.Color(VR_UI_COLORS.bg),
        backgroundOpacity: 0.92,
        borderRadius: 0.05,
        contentDirection: ThreeMeshUI.ContentDirection.COLUMN,
        alignItems: ThreeMeshUI.AlignItems.STRETCH,
        ...getFontOpts(),
    });
    panel.userData.vrIsPanel = true;
    return panel;
}

/**
 * パネル見出しテキスト
 * @param {string} content
 * @returns {import('three-mesh-ui').Text}
 */
export function createPanelTitle(content) {
    return new ThreeMeshUI.Text({
        content,
        fontSize: 0.045,
        color: new THREE.Color(VR_UI_COLORS.text),
        margin: 0.02,
    });
}

/**
 * 説明テキスト
 * @param {string} content
 * @returns {import('three-mesh-ui').Text}
 */
export function createBodyText(content) {
    return new ThreeMeshUI.Text({
        content,
        fontSize: 0.028,
        color: new THREE.Color(VR_UI_COLORS.muted),
        margin: 0.015,
    });
}

/**
 * 行レイアウト Block
 * @param {number} [height]
 * @returns {import('three-mesh-ui').Block}
 */
export function createRow(height = 0.1) {
    return new ThreeMeshUI.Block({
        width: 1,
        height,
        contentDirection: ThreeMeshUI.ContentDirection.ROW,
        justifyContent: ThreeMeshUI.JustifyContent.START,
        alignItems: ThreeMeshUI.AlignItems.CENTER,
        backgroundOpacity: 0,
        ...getFontOpts(),
    });
}

/**
 * i18n キーでラベルを更新
 * @param {import('three-mesh-ui').Text} textEl
 * @param {string} key
 */
export function setI18nText(textEl, key) {
    if (textEl?.set) {
        textEl.set({ content: t(key) });
    }
}

/**
 * 交差オブジェクトから vrMenuAction を辿る
 * @param {THREE.Object3D|null} obj
 * @returns {{ action: string, payload: string, block: THREE.Object3D|null }}
 */
export function resolveMenuActionFromObject(obj) {
    let cur = obj;
    while (cur) {
        if (cur.userData?.vrMenuAction) {
            return {
                action: String(cur.userData.vrMenuAction),
                payload: String(cur.userData.vrActionPayload || ''),
                block: cur,
            };
        }
        cur = cur.parent;
    }
    return { action: '', payload: '', block: null };
}

/**
 * UI メッシュ一覧を収集
 * @param {THREE.Object3D} root
 * @returns {THREE.Object3D[]}
 */
export function collectUiMeshes(root) {
    /** @type {THREE.Object3D[]} */
    const meshes = [];
    root.traverse((child) => {
        if (child.isMesh && child.visible) {
            meshes.push(child);
        }
    });
    return meshes;
}
