// lib/tenant-position-mediasoup.js — 位置専用 WebRtcTransport（VC の send/recv とは独立、ルーター・ワーカーのみ共有）

import {
    buildVcRoomId,
    getIceServers,
    createVoicePlaneWebRtcTransport,
    getOrCreateVCRouter,
    parseWorldIdFromVcRoom,
} from './tenant-mediasoup-core.js';

import {
    POSITION_DATA_LABEL,
    POSITION_DATA_PROTOCOL,
} from './tenant-position-constants.js';

export { POSITION_DATA_LABEL, POSITION_DATA_PROTOCOL };

/**
 * @typedef {object} TenantPositionPeer
 * @property {string} roomId
 * @property {import('mediasoup').types.WebRtcTransport | null} sendTransport
 * @property {import('mediasoup').types.WebRtcTransport | null} recvTransport
 * @property {import('mediasoup').types.DataProducer | null} dataProducer
 * @property {Map<string, import('mediasoup').types.DataConsumer>} dataConsumers
 */

/**
 * @param {string} tenantId
 */
export function createTenantPositionState(tenantId) {
    /** @type {Map<string, TenantPositionPeer>} */
    const posPeers = new Map();

    /**
     * @param {string} socketId
     * @param {import('socket.io').Server} io
     */
    async function cleanupPositionPeer(socketId, io) {
        const peer = posPeers.get(socketId);
        if (!peer) return;

        const worldRoomId = parseWorldIdFromVcRoom(peer.roomId, tenantId);
        if (worldRoomId && peer.dataProducer) {
            io.to(worldRoomId).emit('pos-data-producer-closed', {
                dataProducerId: peer.dataProducer.id,
                peerId: socketId,
            });
        }

        for (const [, consumer] of peer.dataConsumers) {
            try {
                consumer.close();
            } catch {
                /* ignore */
            }
        }
        peer.dataConsumers.clear();

        if (peer.dataProducer) {
            try {
                peer.dataProducer.close();
            } catch {
                /* ignore */
            }
            peer.dataProducer = null;
        }

        if (peer.sendTransport) {
            try {
                peer.sendTransport.close();
            } catch {
                /* ignore */
            }
            peer.sendTransport = null;
        }
        if (peer.recvTransport) {
            try {
                peer.recvTransport.close();
            } catch {
                /* ignore */
            }
            peer.recvTransport = null;
        }

        posPeers.delete(socketId);
    }

    /**
     * 新規 DataProducer を同ルームの他ピアへ通知し consume を促す
     * @param {import('socket.io').Server} io
     * @param {string} vcRoomId
     * @param {string} producerSocketId
     * @param {string} dataProducerId
     */
    function notifyPosDataProducer(io, vcRoomId, producerSocketId, dataProducerId) {
        const worldRoomId = parseWorldIdFromVcRoom(vcRoomId, tenantId);
        if (!worldRoomId) return;

        for (const [peerId, peerData] of posPeers) {
            if (
                peerId !== producerSocketId &&
                peerData.roomId === vcRoomId &&
                peerData.recvTransport
            ) {
                io.to(peerId).emit('pos-new-data-producer', {
                    dataProducerId,
                    peerId: producerSocketId,
                });
            }
        }
    }

    return { posPeers, cleanupPositionPeer, notifyPosDataProducer };
}

/**
 * @param {import('socket.io').Socket} socket
 * @param {import('socket.io').Server} io
 * @param {{ id: string }} tenant
 * @param {ReturnType<typeof createTenantPositionState>} state
 * @param {{
 *   getWorldRoomId: (socket: import('socket.io').Socket) => string | null | undefined,
 *   isValidWorld: (worldId: string) => boolean,
 *   onUpstreamPositionMessage?: (socket: import('socket.io').Socket, payload: Uint8Array) => void,
 * }} deps
 */
export function registerTenantPositionSocketHandlers(socket, io, tenant, state, deps) {
    const tenantId = tenant.id;
    const { posPeers, cleanupPositionPeer, notifyPosDataProducer } = state;

    socket.on('pos-join', async ({ roomId: worldId }, callback) => {
        try {
            if (!worldId || typeof worldId !== 'string' || !deps.isValidWorld(worldId)) {
                return callback({ error: 'invalid_room' });
            }
            const vcRoomId = buildVcRoomId(tenantId, worldId);
            const router = await getOrCreateVCRouter(vcRoomId);

            if (!posPeers.has(socket.id)) {
                posPeers.set(socket.id, {
                    roomId: vcRoomId,
                    sendTransport: null,
                    recvTransport: null,
                    dataProducer: null,
                    dataConsumers: new Map(),
                });
            } else {
                const peer = posPeers.get(socket.id);
                if (peer) peer.roomId = vcRoomId;
            }

            callback({
                rtpCapabilities: router.rtpCapabilities,
                sctpCapabilities: router.sctpCapabilities,
                iceServers: await getIceServers(),
            });
        } catch (error) {
            console.error('[POS-DC] join error:', error);
            callback({ error: error.message });
        }
    });

    socket.on('pos-create-transport', async ({ direction }, callback) => {
        try {
            const peer = posPeers.get(socket.id);
            if (!peer) {
                throw new Error('Peer not found');
            }

            const router = await getOrCreateVCRouter(peer.roomId);
            const transport = await createVoicePlaneWebRtcTransport(router, 'position', {
                enableSctp: true,
            });

            if (direction === 'send') {
                peer.sendTransport = transport;
            } else {
                peer.recvTransport = transport;
            }

            callback({
                id: transport.id,
                iceParameters: transport.iceParameters,
                iceCandidates: transport.iceCandidates,
                dtlsParameters: transport.dtlsParameters,
                sctpParameters: transport.sctpParameters,
            });
        } catch (error) {
            console.error('[POS-DC] create-transport error:', error);
            callback({ error: error.message });
        }
    });

    socket.on('pos-connect-transport', async ({ transportId, dtlsParameters }, callback) => {
        try {
            const peer = posPeers.get(socket.id);
            if (!peer) {
                throw new Error('Peer not found');
            }

            const transport =
                peer.sendTransport?.id === transportId ? peer.sendTransport : peer.recvTransport;
            if (!transport) {
                throw new Error('Transport not found');
            }

            await transport.connect({ dtlsParameters });
            callback({ success: true });
        } catch (error) {
            console.error('[POS-DC] connect-transport error:', error);
            callback({ error: error.message });
        }
    });

    socket.on('pos-produce-data', async ({ transportId, sctpStreamParameters, label, protocol }, callback) => {
        try {
            const peer = posPeers.get(socket.id);
            if (!peer?.sendTransport || peer.sendTransport.id !== transportId) {
                throw new Error('Send transport not found');
            }

            const dataProducer = await peer.sendTransport.produceData({
                sctpStreamParameters,
                label: label || POSITION_DATA_LABEL,
                protocol: protocol ?? POSITION_DATA_PROTOCOL,
            });

            peer.dataProducer = dataProducer;
            socket.data.positionDcActive = true;

            dataProducer.on('transportclose', () => {
                peer.dataProducer = null;
                socket.data.positionDcActive = false;
            });

            dataProducer.on('message', (message, _ppid) => {
                if (typeof deps.onUpstreamPositionMessage === 'function') {
                    const bytes =
                        message instanceof ArrayBuffer
                            ? new Uint8Array(message)
                            : message instanceof Uint8Array
                              ? message
                              : Buffer.isBuffer(message)
                                ? new Uint8Array(message)
                                : null;
                    if (bytes) {
                        deps.onUpstreamPositionMessage(socket, bytes);
                    }
                }
            });

            notifyPosDataProducer(io, peer.roomId, socket.id, dataProducer.id);

            const existing = [];
            for (const [peerId, peerData] of posPeers) {
                if (
                    peerId !== socket.id &&
                    peerData.roomId === peer.roomId &&
                    peerData.dataProducer
                ) {
                    existing.push({
                        dataProducerId: peerData.dataProducer.id,
                        peerId,
                    });
                }
            }

            callback({ dataProducerId: dataProducer.id, existingProducers: existing });
        } catch (error) {
            console.error('[POS-DC] produce-data error:', error);
            callback({ error: error.message });
        }
    });

    socket.on('pos-consume-data', async ({ dataProducerId }, callback) => {
        try {
            const peer = posPeers.get(socket.id);
            if (!peer?.recvTransport) {
                throw new Error('Recv transport not found');
            }

            const router = await getOrCreateVCRouter(peer.roomId);
            const dataConsumer = await peer.recvTransport.consumeData({
                dataProducerId,
                ordered: false,
                maxRetransmits: 0,
            });

            peer.dataConsumers.set(dataConsumer.id, dataConsumer);

            dataConsumer.on('transportclose', () => {
                peer.dataConsumers.delete(dataConsumer.id);
            });

            dataConsumer.on('dataproducerclose', () => {
                peer.dataConsumers.delete(dataConsumer.id);
                socket.emit('pos-data-consumer-closed', { dataConsumerId: dataConsumer.id });
            });

            callback({
                dataConsumerId: dataConsumer.id,
                dataProducerId,
                sctpStreamParameters: dataConsumer.sctpStreamParameters,
                label: dataConsumer.label,
                protocol: dataConsumer.protocol,
            });
        } catch (error) {
            console.error('[POS-DC] consume-data error:', error);
            callback({ error: error.message });
        }
    });

    socket.on('pos-leave', async (_data, callback) => {
        try {
            await cleanupPositionPeer(socket.id, io);
            socket.data.positionDcActive = false;
            if (callback) callback({ success: true });
        } catch (error) {
            console.error('[POS-DC] leave error:', error);
            if (callback) callback({ error: error.message });
        }
    });

    socket.on('disconnect', () => {
        void cleanupPositionPeer(socket.id, io);
    });
}