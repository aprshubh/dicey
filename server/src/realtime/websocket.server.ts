import { createHash, randomUUID } from 'node:crypto';
import type { Server, IncomingMessage } from 'node:http';
import type { Socket } from 'node:net';
import { redisClient } from '../config/redis.js';
import config from '../config/config.js';
import roomService from '../rooms/room.service.js';
import User from '../auth/auth.model.js';
import {
    getCachedUserAuthStatus,
    setCachedUserAuthStatus,
    type IUserAuthStatus,
} from '../auth/utils/redis-token.util.js';

const REALTIME_PATH = '/realtime';
const MAX_FRAME_BYTES = 64 * 1024;
const MAX_CONNECTIONS_PER_USER = 5;

type JsonMessage = Record<string, unknown>;
type Peer = {
    userId: string;
    authVersion: number | null;
    socket: Socket;
    rooms: Set<string>;
    connectionId: string;
    send: (message: JsonMessage) => void;
    close: (code?: number, reason?: string) => void;
};

class WebSocketPeer implements Peer {
    public readonly rooms = new Set<string>();
    private buffer = Buffer.alloc(0);
    private closed = false;
    private closing = false;
    private messageWindowStartedAt = Date.now();
    private messagesInWindow = 0;
    public readonly connectionId = randomUUID();
    public onHeartbeat?: () => void;
    public onText?: (text: string) => void;
    public onClose?: () => void;

    public get isClosed(): boolean {
        return this.closed || this.closing || this.socket.destroyed;
    }

    constructor(
        public readonly userId: string,
        public readonly socket: Socket,
        public readonly authVersion: number | null = null,
    ) {
        socket.on('data', (chunk: Buffer) => this.consume(chunk));
        socket.on('close', () => this.finish());
        socket.on('error', () => this.finish());
        socket.setTimeout(75_000, () => this.close(1001, 'Idle connection'));
    }

    public send(message: JsonMessage): void {
        if (this.closed || this.closing || this.socket.destroyed) return;
        const payload = Buffer.from(JSON.stringify(message));
        if (payload.length > MAX_FRAME_BYTES) return;
        this.writeFrame(0x1, payload);
    }

    public close(code = 1000, reason = 'Connection closed'): void {
        if (this.closed || this.closing) return;
        this.closing = true;
        if (!this.socket.destroyed && this.socket.writableLength <= 512 * 1024) {
            const reasonBytes = Buffer.from(reason).subarray(0, 120);
            const payload = Buffer.alloc(2 + reasonBytes.length);
            payload.writeUInt16BE(code, 0);
            reasonBytes.copy(payload, 2);
            this.writeFrame(0x8, payload);
            this.socket.end();
        } else if (!this.socket.destroyed) {
            this.socket.destroy();
        }
        this.finish();
    }

    public consume(chunk: Buffer): void {
        if (this.closed || this.closing) return;
        this.buffer = Buffer.concat([this.buffer, chunk]);
        while (this.buffer.length >= 2) {
            const first = this.buffer[0];
            const second = this.buffer[1];
            const fin = (first & 0x80) !== 0;
            const reservedBits = first & 0x70;
            const opcode = first & 0x0f;
            const masked = (second & 0x80) !== 0;
            let length = second & 0x7f;
            let offset = 2;

            if (!fin || !masked || reservedBits !== 0) {
                this.close(1002, 'Invalid frame');
                return;
            }
            if (length === 126) {
                if (this.buffer.length < 4) return;
                length = this.buffer.readUInt16BE(2);
                offset = 4;
            } else if (length === 127) {
                if (this.buffer.length < 10) return;
                const extendedLength = this.buffer.readBigUInt64BE(2);
                if (extendedLength > BigInt(MAX_FRAME_BYTES)) {
                    this.close(1009, 'Message too large');
                    return;
                }
                length = Number(extendedLength);
                offset = 10;
            }
            if (length > MAX_FRAME_BYTES) {
                this.close(1009, 'Message too large');
                return;
            }
            const controlFrame = opcode >= 0x8;
            if (controlFrame && (!fin || length > 125)) {
                this.close(1002, 'Invalid control frame');
                return;
            }
            if (this.buffer.length < offset + 4 + length) return;

            const mask = this.buffer.subarray(offset, offset + 4);
            offset += 4;
            const payload = Buffer.from(this.buffer.subarray(offset, offset + length));
            for (let index = 0; index < payload.length; index += 1) {
                payload[index] ^= mask[index % 4];
            }
            this.buffer = this.buffer.subarray(offset + length);

            if (opcode === 0x8) {
                this.close();
                return;
            }
            if (opcode === 0x9) {
                this.onHeartbeat?.();
                this.writeFrame(0xA, payload);
                continue;
            }
            if (opcode === 0xA) continue;
            if (opcode !== 0x1) {
                this.close(1003, 'Only text messages are supported');
                return;
            }
            if (!this.allowMessage()) {
                this.close(1008, 'Message rate limit exceeded');
                return;
            }
            this.onText?.(payload.toString('utf8'));
        }
    }

    private allowMessage(): boolean {
        const now = Date.now();
        if (now - this.messageWindowStartedAt >= 1_000) {
            this.messageWindowStartedAt = now;
            this.messagesInWindow = 0;
        }
        this.messagesInWindow += 1;
        return this.messagesInWindow <= 30;
    }

    private writeFrame(opcode: number, payload: Buffer): void {
        if (this.socket.destroyed) return;
        let header: Buffer;
        if (payload.length < 126) {
            header = Buffer.from([0x80 | opcode, payload.length]);
        } else if (payload.length <= 0xffff) {
            header = Buffer.alloc(4);
            header[0] = 0x80 | opcode;
            header[1] = 126;
            header.writeUInt16BE(payload.length, 2);
        } else {
            header = Buffer.alloc(10);
            header[0] = 0x80 | opcode;
            header[1] = 127;
            header.writeBigUInt64BE(BigInt(payload.length), 2);
        }
        const isControlFrame = opcode >= 0x8;
        if (!isControlFrame && this.socket.writableLength > 512 * 1024) {
            this.closing = true;
            this.finish();
            this.socket.destroy();
            return;
        }
        this.socket.write(Buffer.concat([header, payload]));
    }

    private finish(): void {
        if (this.closed) return;
        this.closed = true;
        this.closing = true;
        this.onClose?.();
    }
}

const connectionsByRoom = new Map<string, Set<WebSocketPeer>>();
const connectionsByUser = new Map<string, Set<WebSocketPeer>>();

const sendError = (peer: WebSocketPeer, code: string, message: string): void => {
    peer.send({ type: 'error', code, message });
};

const isPeerSessionValid = async (peer: WebSocketPeer): Promise<boolean> => {
    if (peer.authVersion === null) return true;
    try {
        let userStatus: IUserAuthStatus | null = await getCachedUserAuthStatus(peer.userId);
        if (!userStatus) {
            const user = await User.findById(peer.userId).select('+passwordChangedAt +isActive +isVerified +authVersion');
            if (!user) {
                peer.close(1008, 'Session revoked');
                return false;
            }
            userStatus = {
                isActive: user.isActive,
                isVerified: user.isVerified,
                authVersion: user.authVersion ?? 0,
                passwordChangedAt: user.passwordChangedAt ? Math.floor(user.passwordChangedAt.getTime() / 1000) : null,
            };
            await setCachedUserAuthStatus(peer.userId, userStatus);
        }
        if (!userStatus.isActive || !userStatus.isVerified || (userStatus.authVersion ?? 0) !== peer.authVersion) {
            peer.close(1008, 'Session revoked');
            return false;
        }
        return true;
    } catch {
        // If DB/Redis check fails transiently, fail closed when peer has bound authVersion
        peer.close(1011, 'Authentication check unavailable');
        return false;
    }
};

const handleClientMessage = async (peer: WebSocketPeer, raw: string): Promise<void> => {
    let message: JsonMessage;
    try {
        message = JSON.parse(raw) as JsonMessage;
    } catch {
        sendError(peer, 'INVALID_MESSAGE', 'Message must be valid JSON.');
        return;
    }

    if (message.type === 'ping') {
        if (!(await isPeerSessionValid(peer))) return;
        await Promise.all([...peer.rooms].map((roomId) =>
            redisClient.expire('dicey:presence:' + roomId + ':' + peer.userId, 90),
        ));
        peer.send({ type: 'pong', timestamp: Date.now() });
        return;
    }

    if (message.type === 'room:subscribe') {
        if (!(await isPeerSessionValid(peer))) return;
        const roomId = typeof message.roomId === 'string' ? message.roomId : '';
        if (!roomId || roomId.length > 64) {
            sendError(peer, 'INVALID_ROOM', 'A valid roomId is required.');
            return;
        }
        if (!peer.rooms.has(roomId) && peer.rooms.size >= 10) {
            sendError(peer, 'ROOM_SUBSCRIPTION_LIMIT', 'A connection can subscribe to at most 10 rooms.');
            return;
        }

        try {
            await roomService.getRoomForMember(roomId, peer.userId);
        } catch {
            sendError(peer, 'ROOM_ACCESS_DENIED', 'You are not a member of this room.');
            return;
        }
        if (peer.isClosed) return;

        // Register in local room set BEFORE reading the final snapshot so no concurrent broadcast is missed
        let peers = connectionsByRoom.get(roomId);
        if (!peers) {
            peers = new Set<WebSocketPeer>();
            connectionsByRoom.set(roomId, peers);
        }
        peers.add(peer);
        peer.rooms.add(roomId);

        const presenceKey = 'dicey:presence:' + roomId + ':' + peer.userId;
        await redisClient.sAdd(presenceKey, peer.connectionId);
        await redisClient.expire(presenceKey, 90);

        if (peer.isClosed) {
            peers.delete(peer);
            if (peers.size === 0) connectionsByRoom.delete(roomId);
            peer.rooms.delete(roomId);
            void redisClient.sRem(presenceKey, peer.connectionId).catch((error: unknown) => {
                console.error('Closed-peer presence cleanup failed:', error);
            });
            return;
        }

        let room;
        try {
            room = await roomService.getRoomForMember(roomId, peer.userId);
        } catch {
            peers.delete(peer);
            if (peers.size === 0) connectionsByRoom.delete(roomId);
            peer.rooms.delete(roomId);
            sendError(peer, 'ROOM_ACCESS_DENIED', 'You are not a member of this room.');
            return;
        }
        if (peer.isClosed) return;

        peer.send({ type: 'room:subscribed', roomId });
        peer.send({ type: 'room:snapshot', room, serverTime: new Date().toISOString() });
        try {
            await redisClient.publish('dicey:realtime', JSON.stringify({
                type: 'room:presence',
                roomId,
                userId: peer.userId,
                status: 'online',
            }));
        } catch (error) {
            console.error('Room presence subscribe broadcast failed:', error);
        }
        return;
    }

    if (message.type === 'room:unsubscribe') {
        const roomId = typeof message.roomId === 'string' ? message.roomId : '';
        peer.rooms.delete(roomId);
        const peers = connectionsByRoom.get(roomId);
        peers?.delete(peer);
        if (peers?.size === 0) connectionsByRoom.delete(roomId);
        try {
            const presenceKey = 'dicey:presence:' + roomId + ':' + peer.userId;
            await redisClient.sRem(presenceKey, peer.connectionId);
            if (await redisClient.sCard(presenceKey) === 0) {
                await redisClient.del(presenceKey);
                await redisClient.publish('dicey:realtime', JSON.stringify({
                    type: 'room:presence',
                    roomId,
                    userId: peer.userId,
                    status: 'offline',
                }));
            }
        } catch (error) {
            console.error('Room presence unsubscribe cleanup failed:', error);
        }
        peer.send({ type: 'room:unsubscribed', roomId });
        return;
    }

    sendError(peer, 'UNSUPPORTED_MESSAGE', 'Use room:subscribe, room:unsubscribe or ping.');
};

const removePeer = async (peer: WebSocketPeer): Promise<void> => {
    const roomIds = [...peer.rooms];
    peer.rooms.clear();

    // Remove local subscriptions first so a Redis outage cannot leak closed sockets.
    for (const roomId of roomIds) {
        const peers = connectionsByRoom.get(roomId);
        peers?.delete(peer);
        if (peers?.size === 0) connectionsByRoom.delete(roomId);
    }

    const userPeers = connectionsByUser.get(peer.userId);
    userPeers?.delete(peer);
    if (userPeers?.size === 0) connectionsByUser.delete(peer.userId);

    for (const roomId of roomIds) {
        try {
            const presenceKey = 'dicey:presence:' + roomId + ':' + peer.userId;
            await redisClient.sRem(presenceKey, peer.connectionId);
            if (await redisClient.sCard(presenceKey) === 0) {
                await redisClient.del(presenceKey);
                await redisClient.publish('dicey:realtime', JSON.stringify({
                    type: 'room:presence',
                    roomId,
                    userId: peer.userId,
                    status: 'offline',
                }));
            }
        } catch (error) {
            // Redis TTL is the fallback when a process disappears during disconnect cleanup.
            console.error('Room presence disconnect cleanup failed:', error);
        }
    }
};

const writeHttpError = (socket: Socket, status: number, message: string): void => {
    if (socket.destroyed) return;
    socket.write(
        `HTTP/1.1 ${status} ${message}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`,
    );
    socket.destroy();
};

interface AuthenticatedTicket {
    userId: string;
    authVersion: number | null;
}

const authenticateUpgrade = async (request: IncomingMessage): Promise<AuthenticatedTicket | null> => {
    const requestUrl = new URL(request.url ?? '/', `http://${request.headers.host ?? 'localhost'}`);
    const ticket = requestUrl.searchParams.get('ticket');
    if (!ticket || ticket.length > 256) return null;
    const ticketHash = createHash('sha256').update(ticket).digest('hex');
    const raw = await redisClient.getDel(`realtime:ticket:${ticketHash}`);
    if (!raw) return null;
    if (raw.startsWith('{')) {
        try {
            const parsed = JSON.parse(raw) as { userId?: unknown; authVersion?: unknown };
            if (typeof parsed.userId === 'string' && parsed.userId.length > 0) {
                return {
                    userId: parsed.userId,
                    authVersion: typeof parsed.authVersion === 'number' ? parsed.authVersion : 0,
                };
            }
            return null;
        } catch {
            return null;
        }
    }
    return { userId: raw, authVersion: null };
};

const acceptUpgrade = async (request: IncomingMessage, socket: Socket, head: Buffer): Promise<void> => {
    const requestUrl = new URL(request.url ?? '/', `http://${request.headers.host ?? 'localhost'}`);
    if (requestUrl.pathname !== REALTIME_PATH) {
        writeHttpError(socket, 404, 'Not Found');
        return;
    }
    const origin = request.headers.origin;
    const originDisallowed = config.isProduction
        ? !origin || !config.allowedOrigins.includes(origin)
        : Boolean(origin && !config.allowedOrigins.includes(origin));
    if (originDisallowed) {
        writeHttpError(socket, 403, 'Forbidden');
        return;
    }
    if (request.method !== 'GET' ||
        request.headers.upgrade?.toLowerCase() !== 'websocket' ||
        !request.headers.connection?.toLowerCase().split(',').map((item) => item.trim()).includes('upgrade') ||
        request.headers['sec-websocket-version'] !== '13') {
        writeHttpError(socket, 400, 'Bad Request');
        return;
    }

    const key = request.headers['sec-websocket-key'];
    if (typeof key !== 'string' || !/^[A-Za-z0-9+/]{22}==$/.test(key) || Buffer.from(key, 'base64').length !== 16) {
        writeHttpError(socket, 400, 'Bad Request');
        return;
    }

    const authTicket = await authenticateUpgrade(request);
    if (!authTicket) {
        writeHttpError(socket, 401, 'Unauthorized');
        return;
    }
    const { userId, authVersion } = authTicket;

    const existing = connectionsByUser.get(userId);
    if ((existing?.size ?? 0) >= MAX_CONNECTIONS_PER_USER) {
        writeHttpError(socket, 429, 'Too Many Requests');
        return;
    }

    const acceptKey = createHash('sha1')
        .update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
        .digest('base64');
    socket.write([
        'HTTP/1.1 101 Switching Protocols',
        'Upgrade: websocket',
        'Connection: Upgrade',
        `Sec-WebSocket-Accept: ${acceptKey}`,
        '',
        '',
    ].join('\r\n'));

    const peer = new WebSocketPeer(userId, socket, authVersion);
    let userPeers = connectionsByUser.get(userId);
    if (!userPeers) {
        userPeers = new Set<WebSocketPeer>();
        connectionsByUser.set(userId, userPeers);
    }
    userPeers.add(peer);
    peer.onText = (text) => {
        void handleClientMessage(peer, text).catch((error: unknown) => {
            console.error('WebSocket message handling failed:', error);
            sendError(peer, 'INTERNAL_ERROR', 'The request could not be processed.');
        });
    };
    peer.onHeartbeat = () => {
        void Promise.all([...peer.rooms].map((roomId) =>
            redisClient.expire('dicey:presence:' + roomId + ':' + peer.userId, 90),
        )).catch((error: unknown) => {
            console.error('WebSocket heartbeat presence refresh failed:', error);
        });
    };
    peer.onClose = () => {
        void removePeer(peer).catch((error: unknown) => {
            console.error('WebSocket presence cleanup failed:', error);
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
            if (message.type === 'auth:session-revoked' && typeof message.userId === 'string') {
                const userPeers = connectionsByUser.get(message.userId);
                if (userPeers) {
                    for (const peer of [...userPeers]) {
                        peer.close(
                            typeof message.code === 'number' ? message.code : 1008,
                            typeof message.reason === 'string' ? message.reason : 'Session revoked',
                        );
                    }
                }
                return;
            }
            if (!message.roomId) return;
            const peers = connectionsByRoom.get(message.roomId);
            if (!peers) return;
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
