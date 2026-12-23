// addons/xr/client/xr-world-scale.js — WebXR（メートル）とワールド単位の変換

/**
 * WebXR の姿勢（メートル）をテナントワールド座標へ合わせる倍率。
 * 眼の高さ・移動速度が VR だけ低く/遅く感じるときはこれを上げる。
 */
export const XR_WORLD_UNIT_SCALE = 10;