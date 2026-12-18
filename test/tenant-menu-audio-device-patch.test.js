// test/tenant-menu-audio-device-patch.test.js
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { patchMenuManagerAudioDevices } from '../public/js/tenant-menu-audio-device-patch.js';

describe('patchMenuManagerAudioDevices', () => {
    it('is idempotent and overrides loadAudioDevices', () => {
        class MenuManager {}
        MenuManager.prototype.loadAudioDevices = async function legacy() {};
        MenuManager.prototype.getAudioDevices = async function legacy() {};
        MenuManager.prototype.switchSettingsSection = function legacy() {};

        patchMenuManagerAudioDevices(MenuManager);
        const loadFn = MenuManager.prototype.loadAudioDevices;
        patchMenuManagerAudioDevices(MenuManager);
        assert.equal(MenuManager.prototype.loadAudioDevices, loadFn);
        assert.equal(typeof loadFn, 'function');
        assert.equal(MenuManager.__tenantAudioDevicePatched, true);
    });
});