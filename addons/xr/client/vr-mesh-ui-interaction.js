// addons/xr/client/vr-mesh-ui-interaction.js
// three-mesh-ui examples/interactive_button.js の updateButtons / raycast パターン

import * as THREE from 'three';
import { resolveMenuActionFromObject } from './vr-ui-helpers.js';

/**
 * @typedef {import('./vr-mesh-ui-vr-control.js').createVrMeshUiControl} CreateVrMeshUiControl
 */

/**
 * VR メニュー用 three-mesh-ui インタラクション（公式サンプル準拠）
 */
export class VrMeshUiInteraction {
    /**
     * @param {THREE.WebGLRenderer} renderer
     * @param {THREE.Scene} scene
     * @param {ReturnType<CreateVrMeshUiControl>} vrControl
     * @param {(action: string, payload: string) => void} onSelect
     */
    constructor(renderer, scene, vrControl, onSelect) {
        this.renderer = renderer;
        this.scene = scene;
        this.vrControl = vrControl;
        this.onSelect = onSelect;

        this.raycaster = new THREE.Raycaster();
        /** @type {THREE.Object3D|null} */
        this._uiRoot = null;
        this._menuActive = false;
        this._selectState = false;
        this._wired = false;
        this._pressedBlock = null;
    }

    wireSelectHandlers() {
        if (this._wired) return;
        this._wired = true;
        const rightIdx = () => this.vrControl.getRightControllerIndex();
        for (let i = 0; i < 2; i++) {
            const c = this.renderer.xr.getController(i);
            c.addEventListener('selectstart', () => {
                if (!this._menuActive || i !== rightIdx()) return;
                this._selectState = true;
                const hit = this._raycast();
                if (hit?.object?.isUI) {
                    this._pressedBlock = hit.object;
                    hit.object.setState('selected');
                }
            });
            c.addEventListener('selectend', () => {
                if (!this._menuActive || i !== rightIdx()) return;
                const hit = this._raycast();
                this._selectState = false;
                if (hit?.object?.isUI) {
                    const resolved = resolveMenuActionFromObject(hit.object);
                    if (resolved.action) {
                        this.onSelect(resolved.action, resolved.payload);
                    }
                }
                this._pressedBlock = null;
            });
        }
    }

    /**
     * @param {boolean} active
     * @param {THREE.Object3D|null} [uiRoot]
     */
    setMenuActive(active, uiRoot = null) {
        if (!active && this._menuActive) {
            this._resetAllButtonsIdle();
        }
        this._menuActive = active;
        this._uiRoot = active ? uiRoot : null;
        this.vrControl.setPointerActive(active);
        if (!active) {
            this._selectState = false;
            this._pressedBlock = null;
        }
    }

    /** @returns {import('three-mesh-ui').Block[]} */
    _collectObjsToTest() {
        if (!this._uiRoot) return [];
        /** @type {import('three-mesh-ui').Block[]} */
        const blocks = [];
        this._uiRoot.traverse((child) => {
            if (child.isUI && child.userData?.vrMenuAction && child.visible) {
                blocks.push(child);
            }
        });
        return blocks;
    }

    /** ThreeMeshUI.update() の直後に呼ぶ */
    update() {
        if (!this._menuActive || !this.renderer.xr.isPresenting) {
            this.vrControl.setPointerActive(false);
            return;
        }

        this.vrControl.setPointerActive(true);
        const rightIdx = this.vrControl.getRightControllerIndex();
        this.vrControl.setFromController(rightIdx, this.raycaster.ray);
        const hit = this._raycast();

        if (hit?.point) {
            this.vrControl.setPointerAt(rightIdx, hit.point);
        } else {
            this.vrControl.hidePointerAt(rightIdx);
        }

        if (this._selectState) return;

        const objs = this._collectObjsToTest();
        const target = hit?.object?.isUI ? hit.object : null;
        for (const obj of objs) {
            if (!obj.isUI) continue;
            if (target && obj === target) {
                obj.setState('hovered');
            } else {
                obj.setState('idle');
            }
        }
    }

    _resetAllButtonsIdle() {
        for (const obj of this._collectObjsToTest()) {
            if (obj.isUI) obj.setState('idle');
        }
    }

    /**
     * interactive_button.js の raycast() と同型（最近接 UI のみ）
     * @returns {THREE.Intersection|null}
     */
    _raycast() {
        const objs = this._collectObjsToTest();
        return objs.reduce((closestIntersection, obj) => {
            const intersection = this.raycaster.intersectObject(obj, true);
            if (!intersection[0]) return closestIntersection;
            if (!closestIntersection || intersection[0].distance < closestIntersection.distance) {
                intersection[0].object = obj;
                return intersection[0];
            }
            return closestIntersection;
        }, null);
    }

    dispose() {
        this._uiRoot = null;
        this._menuActive = false;
        this.vrControl.setPointerActive(false);
    }
}