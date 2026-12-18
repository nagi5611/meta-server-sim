// public/js/tenant-position-datachannel.js — 位置同期 mediasoup DataChannel

import * as mediasoupClient from 'mediasoup-client';
import { encodePositionMotion } from '../../lib/tenant-position-motion.js';
import { POSITION_DATA_LABEL } from '../../lib/tenant-position-constants.js';

/**
 * @param {import('socket.io-client').Socket} socket
 * @param {() => string | null | undefined} getWorldRoomId
 * @param {() => string | null} getPresenceId
 */
export class TenantPositionDataChannel {
    /**
     * @param {import('socket.io-client').Socket} socket
     * @param {() => string | null | undefined} getWorldRoomId
     * @param {() => string | null} getPresenceId
     */
    constructor(socket, getWorldRoomId, getPresenceId) {
        this.socket = socket;
        this.getWorldRoomId = getWorldRoomId;
        this.getPresenceId = getPresenceId;
        /** @type {import('mediasoup-client').types.Device | null} */
        this.device = null;
        /** @type {import('mediasoup-client').types.Transport | null} */
        this.sendTransport = null;
        /** @type {import('mediasoup-client').types.Transport | null} */
        this.recvTransport = null;
        /** @type {import('mediasoup-client').types.DataProducer | null} */
        this.dataProducer = null;
        /** @type {Map<string, import('mediasoup-client').types.DataConsumer>} */
        this.dataConsumers = new Map();
        this.isReady = false;
        this.stats = {
            sent: 0,
            received: 0,
            lastSentAt: 0,
            lastReceivedAt: 0,
        };
        /** @type {((msg: object, meta: { peerId: string }) => void) | null} */
        this.onRemoteMotion = null;
        /** @type {boolean} */
        this.forceSocketFallback = false;

        this._bindSocketEvents();
    }

    _bindSocketEvents() {
        this.socket.on('pos-new-data-producer', async ({ dataProducerId, peerId }) => {
            if (!this.recvTransport || !this.device) return;
            try {
                await this._consumeDataProducer(dataProducerId, peerId);
            } catch (e) {
                console.warn('[POS-DC] consume new producer failed:', e);
            }
        });

        this.socket.on('pos-data-producer-closed', ({ dataProducerId }) => {
            for (const [id, consumer] of this.dataConsumers) {
                if (consumer.dataProducerId === dataProducerId) {
                    this.dataConsumers.delete(id);
                    break;
                }
            }
        });

        this.socket.on('pos-data-consumer-closed', ({ dataConsumerId }) => {
            this.dataConsumers.delete(dataConsumerId);
        });
    }

    /**
     * @param {boolean} disabled
     */
    setForceSocketFallback(disabled) {
        this.forceSocketFallback = !!disabled;
        if (disabled) {
            this.teardown();
        }
    }

    /**
     * @returns {Promise<boolean>}
     */
    async joinCurrentWorld() {
        if (this.forceSocketFallback) return false;
        const worldId = this.getWorldRoomId();
        if (!worldId) return false;

        try {
            const join = await this._emitAsync('pos-join', { roomId: worldId });
            if (join?.error) throw new Error(join.error);

            this.device = new mediasoupClient.Device();
            await this.device.load({
                routerRtpCapabilities: join.rtpCapabilities,
            });

            await this._createTransport('send');
            await this._createTransport('recv');

            /** @type {object[] | null} */
            let existingProducers = null;
            this._captureExistingProducers = (list) => {
                existingProducers = list;
            };

            this.dataProducer = await this.sendTransport.produceData({
                ordered: false,
                maxRetransmits: 0,
                label: POSITION_DATA_LABEL,
                protocol: '',
            });
            this._captureExistingProducers = null;

            const existing = Array.isArray(existingProducers) ? existingProducers : [];
            for (const row of existing) {
                await this._consumeDataProducer(row.dataProducerId, row.peerId);
            }

            this.isReady = true;
            console.log('[POS-DC] ready (mediasoup data channel)');
            return true;
        } catch (e) {
            console.warn('[POS-DC] join failed, socket fallback:', e);
            this.teardown();
            return false;
        }
    }

    /**
     * @param {'send'|'recv'} direction
     */
    async _createTransport(direction) {
        const res = await this._emitAsync('pos-create-transport', { direction });
        if (res?.error) throw new Error(res.error);

        const transport =
            direction === 'send'
                ? this.device.createSendTransport({
                      id: res.id,
                      iceParameters: res.iceParameters,
                      iceCandidates: res.iceCandidates,
                      dtlsParameters: res.dtlsParameters,
                      sctpParameters: res.sctpParameters,
                  })
                : this.device.createRecvTransport({
                      id: res.id,
                      iceParameters: res.iceParameters,
                      iceCandidates: res.iceCandidates,
                      dtlsParameters: res.dtlsParameters,
                      sctpParameters: res.sctpParameters,
                  });

        transport.on('connect', ({ dtlsParameters }, callback, errback) => {
            this._emitAsync('pos-connect-transport', {
                transportId: transport.id,
                dtlsParameters,
            })
                .then((r) => (r?.error ? errback(new Error(r.error)) : callback()))
                .catch(errback);
        });

        if (direction === 'send') {
            transport.on('producedata', ({ sctpStreamParameters, label, protocol, appData }, callback, errback) => {
                this._emitAsync('pos-produce-data', {
                    transportId: transport.id,
                    sctpStreamParameters,
                    label,
                    protocol,
                    appData,
                })
                    .then((r) => {
                        if (r?.error) {
                            errback(new Error(r.error));
                            return;
                        }
                        if (typeof this._captureExistingProducers === 'function' && r?.existingProducers) {
                            this._captureExistingProducers(r.existingProducers);
                        }
                        callback({ id: r.dataProducerId });
                    })
                    .catch(errback);
            });
            this.sendTransport = transport;
        } else {
            this.recvTransport = transport;
        }
    }

    /**
     * @param {string} dataProducerId
     * @param {string} peerId
     */
    async _consumeDataProducer(dataProducerId, peerId) {
        const res = await this._emitAsync('pos-consume-data', { dataProducerId });
        if (res?.error) throw new Error(res.error);

        const consumer = await this.recvTransport.consumeData({
            id: res.dataConsumerId,
            dataProducerId,
            sctpStreamParameters: res.sctpStreamParameters,
            label: res.label,
            protocol: res.protocol,
        });
        this.dataConsumers.set(consumer.id, consumer);

        consumer.on('message', (message) => {
            this.stats.received += 1;
            this.stats.lastReceivedAt = Date.now();
            try {
                const text =
                    typeof message === 'string'
                        ? message
                        : new TextDecoder().decode(
                              message instanceof ArrayBuffer ? new Uint8Array(message) : message,
                          );
                const parsed = JSON.parse(text);
                this.onRemoteMotion?.(parsed, { peerId });
            } catch (e) {
                console.warn('[POS-DC] bad motion message:', e);
            }
        });
    }

    /**
     * mediasoup DataProducer / 下位 RTCDataChannel が送信可能か
     * @returns {boolean}
     */
    isSendPathOpen() {
        if (this.forceSocketFallback || !this.isReady || !this.dataProducer) return false;
        if (this.dataProducer.closed) return false;
        const transportClosed =
            this.sendTransport?.closed === true || this.sendTransport?.connectionState === 'failed';
        return !transportClosed;
    }

    /**
     * @param {object} motionPayload
     */
    sendMotion(motionPayload) {
        if (!this.isSendPathOpen()) return false;
        const presenceId = this.getPresenceId();
        if (!presenceId) return false;

        const bytes = encodePositionMotion({ ...motionPayload, presenceId });
        try {
            this.dataProducer.send(bytes);
        } catch (e) {
            console.warn('[POS-DC] send failed, socket fallback:', e);
            this.teardown();
            return false;
        }
        this.stats.sent += 1;
        this.stats.lastSentAt = Date.now();
        return true;
    }

    teardown() {
        this.isReady = false;
        for (const consumer of this.dataConsumers.values()) {
            try {
                consumer.close();
            } catch {
                /* ignore */
            }
        }
        this.dataConsumers.clear();
        try {
            this.dataProducer?.close();
        } catch {
            /* ignore */
        }
        this.dataProducer = null;
        try {
            this.sendTransport?.close();
        } catch {
            /* ignore */
        }
        try {
            this.recvTransport?.close();
        } catch {
            /* ignore */
        }
        this.sendTransport = null;
        this.recvTransport = null;
        this.device = null;
    }

    /**
     * @param {string} event
     * @param {object} payload
     * @returns {Promise<any>}
     */
    _emitAsync(event, payload) {
        return new Promise((resolve) => {
            this.socket.emit(event, payload, (res) => resolve(res));
        });
    }
}