// public/js/tenant-menu-audio-device-patch.js — 起動時のマイク許可要求と NotAllowedError ログ抑制
import { t } from '../../../metaverse-simple/public/js/metaverse-i18n.js';
import { syncZepAudioMuteFromMenu } from './tenant-zep-ui-audio-sync.js';

/**
 * @param {unknown} error
 * @returns {boolean}
 */
function isNotAllowedError(error) {
    if (!error || typeof error !== 'object') return false;
    const name = /** @type {{ name?: string }} */ (error).name;
    const message = /** @type {{ message?: string }} */ (error).message ?? '';
    return name === 'NotAllowedError' || /permission denied/i.test(message);
}

/**
 * 音声デバイス一覧を <select> に反映する（ラベルなしデバイスも許容）
 * @param {import('../../../metaverse-simple/public/js/menu-manager.js').default} manager
 * @param {MediaDeviceInfo[]} devices
 */
function populateAudioDeviceSelects(manager, devices) {
    const micSelect = document.getElementById('micDevice');
    const speakerSelect = document.getElementById('speakerDevice');
    if (!micSelect || !speakerSelect) return;

    micSelect.innerHTML = `<option value="">${t('settings.defaultDevice')}</option>`;
    speakerSelect.innerHTML = `<option value="">${t('settings.defaultDevice')}</option>`;

    for (const device of devices) {
        if (device.kind === 'audioinput') {
            const option = document.createElement('option');
            option.value = device.deviceId;
            option.textContent =
                device.label || t('menu.micFallbackNumbered', { n: micSelect.options.length });
            micSelect.appendChild(option);
        } else if (device.kind === 'audiooutput') {
            const option = document.createElement('option');
            option.value = device.deviceId;
            option.textContent =
                device.label || t('menu.speakerFallbackNumbered', { n: speakerSelect.options.length });
            speakerSelect.appendChild(option);
        }
    }

    if (manager.settings.micDevice) {
        micSelect.value = manager.settings.micDevice;
    }
    if (manager.settings.speakerDevice) {
        speakerSelect.value = manager.settings.speakerDevice;
    }
}

/**
 * @param {boolean} denied
 */
function setAudioDevicePermissionHint(denied) {
    const hint = document.querySelector('#audio-section .setting-description[data-i18n="settings.micDeviceHint"]');
    if (!hint) return;
    if (denied) {
        hint.textContent = t('menu.micDenied');
        hint.dataset.tenantAudioPermDenied = '1';
        return;
    }
    if (hint.dataset.tenantAudioPermDenied === '1') {
        delete hint.dataset.tenantAudioPermDenied;
        hint.textContent = t('settings.micDeviceHint');
    }
}

/**
 * @param {new (...args: unknown[]) => object} MenuManager
 */
export function patchMenuManagerAudioDevices(MenuManager) {
    if (MenuManager.__tenantAudioDevicePatched) return;
    MenuManager.__tenantAudioDevicePatched = true;

    const proto = MenuManager.prototype;

    /**
     * @param {{ requestPermission?: boolean }} [options]
     */
    proto.loadAudioDevices = async function loadAudioDevicesTenant(options = {}) {
        const requestPermission = options.requestPermission === true;
        try {
            let devices = await navigator.mediaDevices.enumerateDevices();
            const needsLabels = devices.some(
                (d) => (d.kind === 'audioinput' || d.kind === 'audiooutput') && !d.label,
            );

            if (needsLabels && requestPermission) {
                try {
                    const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
                    for (const track of stream.getTracks()) {
                        track.stop();
                    }
                    devices = await navigator.mediaDevices.enumerateDevices();
                    setAudioDevicePermissionHint(false);
                } catch (error) {
                    if (isNotAllowedError(error)) {
                        setAudioDevicePermissionHint(true);
                    } else {
                        console.warn('[Menu] Audio device permission for labels:', error);
                    }
                }
            }

            populateAudioDeviceSelects(this, devices);
        } catch (error) {
            if (!isNotAllowedError(error)) {
                console.warn('[Menu] Failed to load audio devices:', error);
            }
        }
    };

    proto.getAudioDevices = async function getAudioDevicesTenant() {
        /** @type {{ deviceId: string, label: string }[]} */
        const mics = [];
        /** @type {{ deviceId: string, label: string }[]} */
        const speakers = [];
        try {
            let devices = await navigator.mediaDevices.enumerateDevices();
            const needsLabels = devices.some(
                (d) => (d.kind === 'audioinput' || d.kind === 'audiooutput') && !d.label,
            );
            if (needsLabels) {
                try {
                    const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
                    for (const track of stream.getTracks()) {
                        track.stop();
                    }
                    devices = await navigator.mediaDevices.enumerateDevices();
                } catch (error) {
                    if (!isNotAllowedError(error)) {
                        console.warn('[Menu] getAudioDevices failed:', error);
                    }
                }
            }
            let micN = 1;
            let spkN = 1;
            for (const device of devices) {
                if (device.kind === 'audioinput') {
                    mics.push({
                        deviceId: device.deviceId,
                        label: device.label || t('menu.micFallbackNumbered', { n: micN++ }),
                    });
                } else if (device.kind === 'audiooutput') {
                    speakers.push({
                        deviceId: device.deviceId,
                        label: device.label || t('menu.speakerFallbackNumbered', { n: spkN++ }),
                    });
                }
            }
        } catch (error) {
            if (!isNotAllowedError(error)) {
                console.warn('[Menu] getAudioDevices failed:', error);
            }
        }
        return { mics, speakers };
    };

    const originalSwitchSettingsSection = proto.switchSettingsSection;
    proto.switchSettingsSection = function switchSettingsSectionTenant(sectionName) {
        originalSwitchSettingsSection.call(this, sectionName);
        if (sectionName === 'audio') {
            void this.loadAudioDevices({ requestPermission: true });
        }
    };

    const originalToggleMic = proto.toggleMic;
    if (typeof originalToggleMic === 'function') {
        proto.toggleMic = async function toggleMicTenant() {
            await originalToggleMic.call(this);
            if (!this.isMicMuted) {
                void this.loadAudioDevices({ requestPermission: true });
            }
            syncZepAudioMuteFromMenu(this);
        };
    }

    const originalToggleSpeaker = proto.toggleSpeaker;
    if (typeof originalToggleSpeaker === 'function') {
        proto.toggleSpeaker = async function toggleSpeakerTenant() {
            await originalToggleSpeaker.call(this);
            syncZepAudioMuteFromMenu(this);
        };
    }

    for (const hookName of ['updateMicButton', 'updateSpeakerButton', 'updateAudioButtons']) {
        const original = proto[hookName];
        if (typeof original !== 'function') {
            continue;
        }
        proto[hookName] = function tenantZepHookAudioButtons(...args) {
            const result = original.apply(this, args);
            syncZepAudioMuteFromMenu(this);
            return result;
        };
    }
}