// addons/xr/client/vr-mesh-ui-vr-control.js
// three-mesh-ui examples/utils/VRControl.js 準拠（レーザー + ヒットマーカー）

import * as THREE from 'three';
import { XRControllerModelFactory } from 'three/examples/jsm/webxr/XRControllerModelFactory.js';
import { resolveRightControllerIndex } from './vr-controller-utils.js';

/**
 * three-mesh-ui 公式サンプルと同型の VR コントローラー + ポインターレイ
 * @param {THREE.WebGLRenderer} renderer
 */
export function createVrMeshUiControl(renderer) {
    const controllers = [];
    const controllerGrips = [];
    const controllerModelFactory = new XRControllerModelFactory();

    const material = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        alphaMap: new THREE.CanvasTexture(generateRayTexture()),
        transparent: true,
        depthTest: false,
    });

    const geometry = new THREE.BoxGeometry(0.004, 0.004, 0.35);
    geometry.translate(0, 0, -0.15);

    const uvAttribute = geometry.attributes.uv;
    for (let i = 0; i < uvAttribute.count; i++) {
        const [u, v] = (() => {
            switch (i) {
                case 0: return [1, 1];
                case 1: return [0, 0];
                case 2: return [1, 1];
                case 3: return [0, 0];
                case 4: return [0, 0];
                case 5: return [1, 1];
                case 6: return [0, 0];
                case 7: return [1, 1];
                case 8: return [0, 0];
                case 9: return [0, 0];
                case 10: return [1, 1];
                case 11: return [1, 1];
                case 12: return [1, 1];
                case 13: return [1, 1];
                case 14: return [0, 0];
                case 15: return [0, 0];
                default: return [0, 0];
            }
        })();
        uvAttribute.setXY(i, u, v);
    }

    const linesHelper = new THREE.Mesh(geometry, material);
    linesHelper.renderOrder = 1001;
    linesHelper.frustumCulled = false;

    const spriteMaterial = new THREE.SpriteMaterial({
        map: new THREE.CanvasTexture(generatePointerTexture()),
        sizeAttenuation: false,
        depthTest: false,
    });

    const pointer = new THREE.Sprite(spriteMaterial);
    pointer.scale.set(0.015, 0.015, 1);
    pointer.renderOrder = 1002;

    const controller1 = renderer.xr.getController(0);
    const controller2 = renderer.xr.getController(1);

    const controllerGrip1 = renderer.xr.getControllerGrip(0);
    const controllerGrip2 = renderer.xr.getControllerGrip(1);

    if (controller1) controllers.push(controller1);
    if (controller2) controllers.push(controller2);
    if (controllerGrip1) controllerGrips.push(controllerGrip1);
    if (controllerGrip2) controllerGrips.push(controllerGrip2);

    controllers.forEach((controller) => {
        const ray = linesHelper.clone();
        const point = pointer.clone();
        ray.visible = false;
        point.visible = false;
        controller.add(ray, point);
        controller.ray = ray;
        controller.point = point;
    });

    controllerGrips.forEach((controllerGrip) => {
        controllerGrip.add(controllerModelFactory.createControllerModel(controllerGrip));
    });

    const dummyMatrix = new THREE.Matrix4();
    let attachedScene = null;

    function setFromController(controllerID, ray) {
        const controller = controllers[controllerID];
        dummyMatrix.identity().extractRotation(controller.matrixWorld);
        ray.origin.setFromMatrixPosition(controller.matrixWorld);
        ray.direction.set(0, 0, -1).applyMatrix4(dummyMatrix);
    }

    function setPointerAt(controllerID, vec) {
        const controller = controllers[controllerID];
        const localVec = controller.worldToLocal(vec.clone());
        controller.point.position.copy(localVec);
        controller.point.visible = true;
    }

    function hidePointerAt(controllerID) {
        const controller = controllers[controllerID];
        if (controller?.point) controller.point.visible = false;
    }

    function setPointerActive(active) {
        const rightIdx = resolveRightControllerIndex(renderer);
        controllers.forEach((controller, i) => {
            const show = active && i === rightIdx;
            if (controller.ray) controller.ray.visible = show;
            if (!show && controller.point) controller.point.visible = false;
        });
    }

    function attachToScene(scene) {
        if (attachedScene === scene) return;
        detachFromScene();
        attachedScene = scene;
        for (const g of controllerGrips) scene.add(g);
        for (const c of controllers) scene.add(c);
    }

    function detachFromScene() {
        if (!attachedScene) return;
        for (const g of controllerGrips) attachedScene.remove(g);
        for (const c of controllers) attachedScene.remove(c);
        attachedScene = null;
        setPointerActive(false);
    }

    function getRightControllerIndex() {
        return resolveRightControllerIndex(renderer);
    }

    return {
        controllers,
        controllerGrips,
        setFromController,
        setPointerAt,
        hidePointerAt,
        setPointerActive,
        attachToScene,
        detachFromScene,
        getRightControllerIndex,
    };
}

function generateRayTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    const gradient = ctx.createLinearGradient(0, 0, 64, 0);
    gradient.addColorStop(0, 'black');
    gradient.addColorStop(1, 'white');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 64, 64);
    return canvas;
}

function generatePointerTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    ctx.beginPath();
    ctx.arc(32, 32, 29, 0, 2 * Math.PI);
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.fillStyle = 'white';
    ctx.fill();
    return canvas;
}