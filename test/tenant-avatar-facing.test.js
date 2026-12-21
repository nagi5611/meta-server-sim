import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    VRM_AVATAR_YAW_OFFSET_RAD,
    applyVrmFacingYawOffset,
    offsetAvatarYawRad,
} from '../lib/tenant-avatar-facing.js';

describe('tenant-avatar-facing', () => {
    it('VRM yaw offset is 180 degrees', () => {
        assert.equal(VRM_AVATAR_YAW_OFFSET_RAD, Math.PI);
    });

    it('applyVrmFacingYawOffset adds pi to root rotation.y', () => {
        const root = { rotation: { y: 0.25 } };
        applyVrmFacingYawOffset(root);
        assert.equal(root.rotation.y, 0.25 + Math.PI);
    });

    it('offsetAvatarYawRad adds pi to controller yaw', () => {
        assert.equal(offsetAvatarYawRad(0), Math.PI);
        assert.equal(offsetAvatarYawRad(Math.PI / 2), Math.PI * 1.5);
    });
});