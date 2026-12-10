import { createHash } from 'node:crypto';
import type { IncomingMessage, Server } from 'node:http';
import type { Socket } from 'node:net';
import config from '../../config/config.js';
import { redisClient } from '../../config/redis.js';
import { logEvent } from '../../shared/middlewares/request-logger.middleware.js';
import { authenticateUpgrade, writeHttpError } from './websocket.auth.js';
import {
    connectionsByRoom,
    connectionsByUser,
    handleClientMessage,
    removePeer,
    sendError,
} from './websocket.handlers.js';
import {
    MAX_CONNECTIONS_PER_USER,
    REALTIME_PATH,
    SESSION_REPLACED_CLOSE_CODE,
    WebSocketPeer,
} from './websocket.peer.js';

const acceptUpgrade = async (
    request: IncomingMessage,
    socket: Socket,
    head: Buffer,
): Promise<void> => {
    const requestUrl = new URL(
        request.url ?? '/',
        `http://${request.headers.host ?? 'localhost'}`,
    );
    if (requestUrl.pathname !== REALTIME_PATH) {
        writeHttpError(socket, 404, 'Not Found');
        return;
    }
    const origin = request.headers.origin;
    // Browsers always include Origin on WebSocket upgrades; native mobile apps omit it and authenticate via single-use ticket.
    const originDisallowed = Boolean(origin && !config.allowedOrigins.includes(origin));
    if (originDisallowed) {
        writeHttpError(socket, 403, 'Forbidden');
        return;
    }
    if (
        request.method !== 'GET' ||
        request.headers.upgrade?.toLowerCase() !== 'websocket' ||
        !request.headers.connection
            ?.toLowerCase()
            .split(',')
            .map((item) => item.trim())
            .includes('upgrade') ||
        request.headers['sec-websocket-version'] !== '13'
    ) {
        writeHttpError(socket, 400, 'Bad Request');
        return;
    }

    const key = request.headers['sec-websocket-key'];
    if (
        typeof key !== 'string' ||
        !/^[A-Za-z0-9+/]{22}==$/.test(key) ||
        Buffer.from(key, 'base64').length !== 16
    ) {
        writeHttpError(socket, 400, 'Bad Request');
        return;
    }

    const authTicket = await authenticateUpgrade(request);
    if (!authTicket) {
        writeHttpError(socket, 401, 'Unauthorized');
        return;
    }
    const { userId, authVersion } = authTicket;

    const acceptKey = createHash('sha1')
        .update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
        .digest('base64');
    socket.write(
        [
            'HTTP/1.1 101 Switching Protocols',
            'Upgrade: websocket',
            'Connection: Upgrade',
            `Sec-WebSocket-Accept: ${acceptKey}`,
            '',
            '',
        ].join('\r\n'),
    );

    const peer = new WebSocketPeer(userId, socket, authVersion);

    // Enforce single active connection per account (MAX_CONNECTIONS_PER_USER = 1):
    // displace older local and cross-instance connections for this userId so voice/game state stays isolated.
    const existing = connectionsByUser.get(userId);
    if (existing && existing.size >= MAX_CONNECTIONS_PER_USER) {
        const toReplace = [...existing];
        for (const oldPeer of toReplace) {
            oldPeer.send({
                type: 'session:replaced',
                code: 'SESSION_REPLACED',
                message: 'Your account was opened in another tab or device.',
            });
            oldPeer.close(SESSION_REPLACED_CLOSE_CODE, 'Replaced by a newer session');
        }
    }

    let userPeers = connectionsByUser.get(userId);
    if (!userPeers) {
        userPeers = new Set<WebSocketPeer>();
        connectionsByUser.set(userId, userPeers);
    }
    userPeers.add(peer);

    if (redisClient.isReady) {
        void redisClient
            .publish(
                'dicey:realtime',
                JSON.stringify({
                    type: 'auth:connection-replaced',
                    userId,
                    keepConnectionId: peer.connectionId,
                    code: SESSION_REPLACED_CLOSE_CODE,
                    reason: 'Replaced by a newer session',
                }),
            )
            .catch(() => {
                // Local connections were already replaced synchronously above
            });
    }
    peer.onText = (text) => {
        void handleClientMessage(peer, text).catch((error: unknown) => {
            logEvent('error', 'ws_message_error', {
                userId: peer.userId,
                connectionId: peer.connectionId,
                error: error instanceof Error ? error.message : String(error),
            });
            sendError(peer, 'INTERNAL_ERROR', 'The request could not be processed.');
        });
    };
    peer.onHeartbeat = () => {
        void Promise.all(
            [...peer.rooms].map((roomId) =>
                redisClient.expire('dicey:presence:' + roomId + ':' + peer.userId, 90),
            ),
        ).catch((error: unknown) => {
            logEvent('error', 'ws_heartbeat_error', {
                userId: peer.userId,
                error: error instanceof Error ? error.message : String(error),
            });
        });
    };
    peer.onClose = () => {
        void removePeer(peer).catch((error: unknown) => {
            logEvent('error', 'ws_cleanup_error', {
                userId: peer.userId,
                error: error instanceof Error ? error.message : String(error),
            });
        });
    };
    if (head.length > 0) peer.consume(head);
};

export const closeUserRealtimeConnections = (
    userId: string,
    code = 1008,
    reason = 'Session revoked',
): number => {
    const peers = connectionsByUser.get(userId);
    if (peers && peers.size > 0) {
        const snapshot = [...peers];
        for (const peer of snapshot) {
            if (code === SESSION_REPLACED_CLOSE_CODE) {
                peer.send({
                    type: 'session:replaced',
                    code: 'SESSION_REPLACED',
                    message: reason,
                });
            }
            peer.close(code, reason);
        }
    }
    if (redisClient.isReady) {
        void redisClient
            .publish(
                'dicey:realtime',
                JSON.stringify({
                    type: 'auth:session-revoked',
                    userId,
                    code,
                    reason,
                }),
            )
            .catch(() => {
                // Local connections were already closed synchronously above
            });
    }
    return peers?.size ?? 0;
};

export const closeRealtimeConnections = (): void => {
    for (const peers of connectionsByUser.values()) {
        for (const peer of peers) peer.close(1001, 'Server shutting down');
    }
};

export const attachRealtimeServer = async (server: Server): Promise<void> => {
    const subscriber = redisClient.duplicate();
    subscriber.on('error', (error) => {
        console.error('Realtime Redis subscriber error:', error.message);
    });
    await subscriber.connect();
    await subscriber.subscribe('dicey:realtime', (raw) => {
        try {
            const message = JSON.parse(raw) as {
                type?: string;
                userId?: string;
                code?: number;
                reason?: string;
                roomId?: string;
                [key: string]: unknown;
            };
            if (message.type === 'auth:connection-replaced' && typeof message.userId === 'string') {
                const userPeers = connectionsByUser.get(message.userId);
                const keepConnectionId = typeof message.keepConnectionId === 'string' ? message.keepConnectionId : '';
                if (userPeers) {
                    const code = typeof message.code === 'number' ? message.code : SESSION_REPLACED_CLOSE_CODE;
                    const reason =
                        typeof message.reason === 'string' ? message.reason : 'Replaced by a newer session';
                    for (const peer of [...userPeers]) {
                        if (peer.connectionId === keepConnectionId) continue;
                        peer.send({
                            type: 'session:replaced',
                            code: 'SESSION_REPLACED',
                            message: 'Your account was opened in another tab or device.',
                        });
                        peer.close(code, reason);
                    }
                }
                return;
            }
            if (message.type === 'auth:session-revoked' && typeof message.userId === 'string') {
                const userPeers = connectionsByUser.get(message.userId);
                if (userPeers) {
                    const code = typeof message.code === 'number' ? message.code : 1008;
                    const reason = typeof message.reason === 'string' ? message.reason : 'Session revoked';
                    for (const peer of [...userPeers]) {
                        if (code === SESSION_REPLACED_CLOSE_CODE) {
                            peer.send({
                                type: 'session:replaced',
                                code: 'SESSION_REPLACED',
                                message: reason,
                            });
                        }
                        peer.close(code, reason);
                    }
                }
                return;
            }
            if (message.type === 'room:member-removed' && typeof message.roomId === 'string' && typeof message.userId === 'string') {
                const roomPeers = connectionsByRoom.get(message.roomId);
                if (roomPeers) {
                    for (const peer of [...roomPeers]) {
                        if (peer.userId === message.userId) {
                            roomPeers.delete(peer);
                            peer.rooms.delete(message.roomId);
                        }
                    }
                    if (roomPeers.size === 0) {
                        connectionsByRoom.delete(message.roomId);
                    } else {
                        const voiceLeaveMessage = {
                            type: 'voice:leave',
                            roomId: message.roomId,
                            userId: message.userId,
                        };
                        for (const peer of roomPeers) {
                            peer.send(voiceLeaveMessage);
                        }
                    }
                }
                return;
            }
            if (!message.roomId) {
                if (typeof message.targetUserId === 'string') {
                    const userPeers = connectionsByUser.get(message.targetUserId);
                    if (userPeers) {
                        for (const peer of userPeers) peer.send(message);
                    }
                }
                return;
            }
            const peers = connectionsByRoom.get(message.roomId);
            if (!peers) return;
            if (typeof message.targetUserId === 'string') {
                for (const peer of peers) {
                    if (peer.userId === message.targetUserId) {
                        peer.send(message);
                    }
                }
                return;
            }
            for (const peer of peers) peer.send(message);
        } catch (error) {
            console.error('Invalid realtime pub/sub payload:', error);
        }
    });

    server.on('upgrade', (request, socket, head) => {
        void acceptUpgrade(request, socket as Socket, head).catch((error: unknown) => {
            console.error('WebSocket upgrade failed:', error);
            const netSocket = socket as Socket;
            if (!netSocket.destroyed && netSocket.bytesWritten === 0) {
                writeHttpError(netSocket, 500, 'Internal Server Error');
            } else {
                netSocket.destroy();
            }
        });
    });

    server.once('close', () => {
        void subscriber.unsubscribe('dicey:realtime').finally(() => subscriber.quit());
        closeRealtimeConnections();
        connectionsByRoom.clear();
        connectionsByUser.clear();
    });
};
