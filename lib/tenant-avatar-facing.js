// lib/tenant-avatar-facing.js — VRM アバターの正面補正（Three.js 移動軸との差）

/** VRM モデルは GLB 既定アバターと逆方向を向くため Y 軸 180° 補正する */
export const VRM_AVATAR_YAW_OFFSET_RAD = Math.PI;

/**
 * ロード直後の VRM ルートに正面オフセットを一度だけ適用する
 * @param {{ rotation?: { y?: number } } | null | undefined} root
 */
export function applyVrmFacingYawOffset(root) {
    if (!root?.rotation) return;
    root.rotation.y = (root.rotation.y || 0) + VRM_AVATAR_YAW_OFFSET_RAD;
}

/**
 * ネットワーク／コントローラの Y 回転に VRM 用オフセットを加える（主にテスト用）
 * @param {number} yawRad
 * @returns {number}
 */
export function offsetAvatarYawRad(yawRad) {
    if (!Number.isFinite(yawRad)) return VRM_AVATAR_YAW_OFFSET_RAD;
    return yawRad + VRM_AVATAR_YAW_OFFSET_RAD;
}