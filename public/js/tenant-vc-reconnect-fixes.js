// public/js/tenant-vc-reconnect-fixes.js — Socket 再接続時の VC / Video VC レース緩和
import * as mediasoupClient from 'mediasoup-client';

/**
 * @param {unknown} err
 */
function isPeerNotFoundError(err) {
    const msg = err instanceof Error ? err.message : String(err);
    return /peer not found|peer_not_found/i.test(msg);
}

/**
 * @param {object} manager
 */
function closeLocalVoiceTransports(manager) {
    if (manager.audioProducer) {
        try {
            manager.audioProducer.close();
        } catch {
            /* ignore */
        }
        manager.audioProducer = null;
    }
    if (manager.sendTransport) {
        try {
            manager.sendTransport.close();
        } catch {
            /* ignore */
        }
        manager.sendTransport = null;
    }
    if (manager.recvTransport) {
        try {
            manager.recvTransport.close();
        } catch {
            /* ignore */
        }
        manager.recvTransport = null;
    }
}

/**
 * @param {new (...args: unknown[]) => object} VoiceChatManager
 */
export function patchVoiceChatManager(VoiceChatManager) {
    if (VoiceChatManager.__tenantSimReconnectPatched) return;
    VoiceChatManager.__tenantSimReconnectPatched = true;

    const proto = VoiceChatManager.prototype;
    const originalCreateRecv = proto.createRecvTransport;
    const originalCreateSend = proto.createSendTransport;
    const originalChangeRoom = proto.changeRoom;

    proto.prepareForSocketReconnect = function prepareForSocketReconnect() {
        this.__joinRoomInflight = null;
        this.stopMicAnalyzer?.();
        this.stopProducerMonitoring?.();
        for (const [, consumerData] of this.consumers ?? []) {
            try {
                consumerData.consumer?.track?.stop?.();
                consumerData.consumer?.close?.();
            } catch {
                /* ignore */
            }
        }
        this.consumers?.clear?.();
        closeLocalVoiceTransports(this);
        this.isJoined = false;
        this.isMicEnabled = false;
    };

    async function rejoinCurrentVcRoomIfNeeded(manager) {
        if (!manager.currentRoomId) return;
        const rejoin = await manager.emitAsync('vc-join', { roomId: manager.currentRoomId });
        if (rejoin?.error) {
            throw new Error(rejoin.error);
        }
    }

    proto.createRecvTransport = async function createRecvTransportWithRetry() {
        try {
            return await originalCreateRecv.call(this);
        } catch (err) {
            if (!isPeerNotFoundError(err)) {
                throw err;
            }
            await rejoinCurrentVcRoomIfNeeded(this);
            return originalCreateRecv.call(this);
        }
    };

    proto.createSendTransport = async function createSendTransportWithRetry() {
        try {
            return await originalCreateSend.call(this);
        } catch (err) {
            if (!isPeerNotFoundError(err)) {
                throw err;
            }
            await rejoinCurrentVcRoomIfNeeded(this);
            return originalCreateSend.call(this);
        }
    };

    proto.joinRoom = async function joinRoomSerialized(roomId) {
        if (this.__joinRoomInflight) {
            return this.__joinRoomInflight;
        }
        const run = async () => {
            try {
                console.log(`[VC] Joining room: ${roomId}`);
                this.currentRoomId = roomId;

                const { rtpCapabilities, iceServers, error } = await this.emitAsync('vc-join', {
                    roomId,
                });
                if (error) {
                    throw new Error(error);
                }

                if (iceServers?.length > 0) {
                    this.iceServers = iceServers;
                    console.log(
                        `[VC] ICE servers configured:`,
                        iceServers.map((s) => s.urls),
                    );
                }

                if (!this.device) {
                    this.device = new mediasoupClient.Device();
                }
                if (!this.device.loaded) {
                    await this.device.load({ routerRtpCapabilities: rtpCapabilities });
                    console.log('[VC] Device loaded');
                }

                if (this.isSpeakerEnabled) {
                    await this.createRecvTransport();
                }

                this.isJoined = true;
                console.log('[VC] Joined room successfully');
            } catch (error) {
                console.error('[VC] Failed to join room:', error);
                this.isJoined = false;
                throw error;
            }
        };
        this.__joinRoomInflight = run().finally(() => {
            this.__joinRoomInflight = null;
        });
        return this.__joinRoomInflight;
    };

    proto.changeRoom = async function changeRoomSerialized(newRoomId) {
        try {
            await this.__joinRoomInflight;
        } catch {
            /* prior join failed; still attempt room change */
        }
        return originalChangeRoom.call(this, newRoomId);
    };
}

/**
 * @param {new (...args: unknown[]) => object} VideoChatManager
 */
export function patchVideoChatManager(VideoChatManager) {
    if (VideoChatManager.__tenantSimReconnectPatched) return;
    VideoChatManager.__tenantSimReconnectPatched = true;

    const proto = VideoChatManager.prototype;
    const originalChangeRoom = proto.changeRoom;

    proto.prepareForSocketReconnect = function prepareForSocketReconnect() {
        this.__joinRoomInflight = null;
        if (this.sendTransport) {
            try {
                this.sendTransport.close();
            } catch {
                /* ignore */
            }
            this.sendTransport = null;
        }
        if (this.recvTransport) {
            try {
                this.recvTransport.close();
            } catch {
                /* ignore */
            }
            this.recvTransport = null;
        }
        this.isJoined = false;
    };

    proto.joinRoom = async function joinRoomSerialized(roomId) {
        if (this.__joinRoomInflight) {
            return this.__joinRoomInflight;
        }
        const run = async () => {
            this.currentRoomId = roomId;

            const { rtpCapabilities, iceServers, error } = await this.emitAsync('video-vc-join', {
                roomId,
            });
            if (error) {
                throw new Error(error);
            }

            if (iceServers?.length > 0) {
                this.iceServers = iceServers;
            }

            if (!this.device) {
                this.device = new mediasoupClient.Device();
            }
            if (!this.device.loaded) {
                await this.device.load({ routerRtpCapabilities: rtpCapabilities });
            }

            this.isJoined = true;
        };
        this.__joinRoomInflight = run().finally(() => {
            this.__joinRoomInflight = null;
        });
        return this.__joinRoomInflight;
    };

    proto.changeRoom = async function changeRoomSerialized(newRoomId) {
        try {
            await this.__joinRoomInflight;
        } catch {
            /* ignore */
        }
        return originalChangeRoom.call(this, newRoomId);
    };
}

/**
 * @param {{ networkManager?: { socket?: import('socket.io-client').Socket }, voiceChatManager?: object, videoChatManager?: object }} app
 */
export function wireTenantVcReconnectHandlers(app) {
    const socket = app.networkManager?.socket;
    if (!socket || socket.__tenantVcReconnectWired) return;
    socket.__tenantVcReconnectWired = true;
    socket.on('disconnect', () => {
        app.voiceChatManager?.prepareForSocketReconnect?.();
        app.videoChatManager?.prepareForSocketReconnect?.();
    });
}