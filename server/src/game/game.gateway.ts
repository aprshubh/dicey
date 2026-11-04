import type { Server as HttpServer } from 'node:http';
import { Server, type Socket } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import { z } from 'zod';
import User from '../auth/auth.model.js';
import { isAccessTokenBlacklisted } from '../auth/utils/redis-token.util.js';
import { verifyAccessToken } from '../auth/utils/token.util.js';
import config from '../config/config.js';
import { redisClient } from '../config/redis.js';
import {
    applyGameAction,
    closeRoom,
    createRoom,
    getGameState,
    getRoomForUser,
    joinRoom,
    leaveRoom,
    listPublicRooms,
    resumeUserRooms,
    roomChannel,
    startGame,
    GameServiceError,
} from './game.service.js';

interface SocketUserData {
    userId: string;
    email: string;
    role: string;
}

type Ack = (response: {
    ok: boolean;
    data?: unknown;
    error?: { code: string; message: string };
}) => void;

const createRoomSchema = z.object({
    visibility: z.enum(['public', 'private']).default('private'),
    maxPlayers: z.union([z.literal(2), z.literal(3), z.literal(4)]).default(4),
    rules: z.object({
        extraTurnOnSix: z.boolean().optional(),
        extraTurnOnCapture: z.boolean().optional(),
        extraTurnOnFinish: z.boolean().optional(),
        threeSixesLoseTurn: z.boolean().optional(),
        captureEnabled: z.boolean().optional(),
        blockadesEnabled: z.boolean().optional(),
        blockadesBlockPath: z.boolean().optional(),
        exactFinishRequired: z.boolean().optional(),
    }).optional(),
});
const codeSchema = z.object({ code: z.string().trim().regex(/^[A-Fa-f0-9]{12}$/) });
const roomIdSchema = z.object({ roomId: z.string().regex(/^[a-f\d]{24}$/i) });
const actionSchema = z.object({
    roomId: z.string().regex(/^[a-f\d]{24}$/i),
    expectedVersion: z.number().int().nonnegative(),
});
const moveSchema = actionSchema.extend({ tokenId: z.string().min(1).max(100) });

const incrementWindowCounter = async (key: string, ttlSeconds: number): Promise<number> => Number(
    await redisClient.eval(
        "local count = redis.call('INCR', KEYS[1]); if count == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]); end; return count",
        { keys: [key], arguments: [String(ttlSeconds)] },
    ),
);

const enforceRoomRateLimit = async (userId: string): Promise<void> => {
    const count = await incrementWindowCounter(`rate:game-room:${userId}`, 10);
    if (count > 10) throw new GameServiceError('RATE_LIMITED', 'Too many room requests. Slow down.');
};

const getSocketToken = (socket: Socket): string | undefined => {
    const authToken = socket.handshake.auth?.token;
    if (typeof authToken === 'string' && authToken.trim()) return authToken.trim();
    const authorization = socket.handshake.headers.authorization;
    if (authorization?.startsWith('Bearer ')) return authorization.slice(7).trim();
    const cookie = socket.handshake.headers.cookie;
    if (!cookie) return undefined;
    const accessCookie = cookie.split(';').map((part) => part.trim())
        .find((part) => part.startsWith('accessToken='));
    if (!accessCookie) return undefined;
    try {
        return decodeURIComponent(accessCookie.slice('accessToken='.length));
    } catch {
        return undefined;
    }
};

const asError = (error: unknown) => {
    if (error instanceof GameServiceError) {
        return { code: error.code, message: error.message };
    }
    if (error instanceof z.ZodError) {
        return { code: 'VALIDATION_ERROR', message: error.issues.map((issue) => issue.message).join('; ') };
    }
    console.error('Socket handler failed:', error);
    return { code: 'INTERNAL_ERROR', message: 'The request could not be completed.' };
};

const acknowledge = async (
    socket: Socket,
    ack: unknown,
    task: () => Promise<unknown>,
): Promise<void> => {
    try {
        const token = socket.data.accessToken as string | undefined;
        const expiresAt = socket.data.expiresAt as number | undefined;
        if (!token || !expiresAt || expiresAt * 1000 <= Date.now() || await isAccessTokenBlacklisted(token)) {
            throw new GameServiceError('TOKEN_REVOKED', 'Your session has expired. Reconnect to continue.');
        }
        const data = await task();
        if (typeof ack === 'function') (ack as Ack)({ ok: true, data });
    } catch (error) {
        const safeError = asError(error);
        if (typeof ack === 'function') (ack as Ack)({ ok: false, error: safeError });
        else socket.emit('game:error', safeError);
    }
};

const enforceRateLimit = async (userId: string): Promise<void> => {
    const count = await incrementWindowCounter(`rate:game-action:${userId}`, 1);
    if (count > 20) throw new GameServiceError('RATE_LIMITED', 'Too many game actions. Slow down.');
};

export const createGameGateway = async (httpServer: HttpServer) => {
    const pubClient = redisClient.duplicate();
    const subClient = redisClient.duplicate();
    await Promise.all([pubClient.connect(), subClient.connect()]);

    const io = new Server(httpServer, {
        path: '/socket.io',
        cors: {
            origin: config.allowedOrigins,
            credentials: true,
            methods: ['GET', 'POST'],
        },
        allowRequest: (request, callback) => {
            const origin = request.headers.origin;
            callback(null, !origin || config.allowedOrigins.includes(origin));
        },
        transports: ['websocket', 'polling'],
        maxHttpBufferSize: 16 * 1024,
        pingInterval: 25_000,
        pingTimeout: 20_000,
        connectTimeout: 10_000,
    });
    io.adapter(createAdapter(pubClient, subClient));

    io.use(async (socket, next) => {
        try {
            const token = getSocketToken(socket);
            if (!token) return next(new Error('AUTHENTICATION_REQUIRED'));
            if (await isAccessTokenBlacklisted(token)) return next(new Error('TOKEN_REVOKED'));
            const payload = verifyAccessToken(token);
            const user = await User.findById(payload.userId).select('_id isActive +passwordChangedAt');
            if (!user || !user.isActive) return next(new Error('ACCOUNT_UNAVAILABLE'));
            const issuedAt = (payload as { iat?: number }).iat;
            if (user.passwordChangedAt && issuedAt
                && Math.floor(user.passwordChangedAt.getTime() / 1000) > issuedAt) {
                return next(new Error('PASSWORD_CHANGED'));
            }
            const expiresAt = (payload as { exp?: number }).exp;
            if (!expiresAt || expiresAt * 1000 <= Date.now()) return next(new Error('ACCESS_TOKEN_EXPIRED'));
            socket.data.accessToken = token;
            socket.data.expiresAt = expiresAt;
            socket.data.user = {
                userId: String(user._id),
                email: payload.email,
                role: payload.role,
            } satisfies SocketUserData;
            next();
        } catch {
            next(new Error('INVALID_ACCESS_TOKEN'));
        }
    });

    io.on('connection', (socket) => {
        const user = socket.data.user as SocketUserData;
        const presenceKey = `presence:user:${user.userId}`;
        const expiryTimer = setTimeout(() => socket.disconnect(true), Math.max(0, (socket.data.expiresAt as number) * 1000 - Date.now()));
        expiryTimer.unref();
        // Register event handlers synchronously before any asynchronous Redis/DB work.
        // Otherwise a fast client can emit immediately after "connect" and lose its first event.
        void (async () => {
            try {
                await redisClient.eval(
                    "redis.call('SADD', KEYS[1], ARGV[1]); redis.call('EXPIRE', KEYS[1], ARGV[2]); return 1",
                    { keys: [presenceKey], arguments: [socket.id, '120'] },
                );
                const firstConnection = await redisClient.sCard(presenceKey) === 1;
                const sessions = await resumeUserRooms(user.userId);
                for (const session of sessions) {
                    const channel = roomChannel(session.room.id);
                    await socket.join(channel);
                    socket.emit('game:room:resumed', session);
                    if (firstConnection) {
                        socket.to(channel).emit('game:player:presence', { userId: user.userId, online: true });
                    }
                }
            } catch (error) {
                console.error('Socket initialization failed:', error);
                socket.emit('game:error', { code: 'RESUME_FAILED', message: 'Could not restore active rooms.' });
            }
        })();

        socket.on('game:room:create', (payload: unknown, ack?: Ack) => {
            void acknowledge(socket, ack, async () => {
                await enforceRoomRateLimit(user.userId);
                const input = createRoomSchema.parse(payload ?? {});
                const room = await createRoom(user.userId, input);
                await socket.join(roomChannel(room.id));
                io.emit('game:lobby:updated');
                return room;
            });
        });

        socket.on('game:room:join', (payload: unknown, ack?: Ack) => {
            void acknowledge(socket, ack, async () => {
                await enforceRoomRateLimit(user.userId);
                const input = codeSchema.parse(payload);
                const room = await joinRoom(user.userId, input.code);
                socket.join(roomChannel(room.id));
                io.to(roomChannel(room.id)).emit('game:room:updated', room);
                io.emit('game:lobby:updated');
                return room;
            });
        });

        socket.on('game:room:list', (_payload: unknown, ack?: Ack) => {
            void acknowledge(socket, ack, async () => listPublicRooms());
        });

        socket.on('game:room:start', (payload: unknown, ack?: Ack) => {
            void acknowledge(socket, ack, async () => {
                const input = roomIdSchema.parse(payload);
                const result = await startGame(input.roomId, user.userId);
                io.to(roomChannel(input.roomId)).emit('game:started', result);
                io.emit('game:lobby:updated');
                return result;
            });
        });

        socket.on('game:room:leave', (payload: unknown, ack?: Ack) => {
            void acknowledge(socket, ack, async () => {
                const input = roomIdSchema.parse(payload);
                const room = await leaveRoom(input.roomId, user.userId);
                await socket.leave(roomChannel(input.roomId));
                io.to(roomChannel(input.roomId)).emit('game:room:updated', room);
                io.emit('game:lobby:updated');
                return room;
            });
        });

        socket.on('game:room:close', (payload: unknown, ack?: Ack) => {
            void acknowledge(socket, ack, async () => {
                const input = roomIdSchema.parse(payload);
                const result = await closeRoom(input.roomId, user.userId);
                io.to(roomChannel(input.roomId)).emit('game:room:closed', result);
                io.in(roomChannel(input.roomId)).socketsLeave(roomChannel(input.roomId));
                io.emit('game:lobby:updated');
                return result;
            });
        });

        socket.on('game:state:get', (payload: unknown, ack?: Ack) => {
            void acknowledge(socket, ack, async () => {
                const input = roomIdSchema.parse(payload);
                const room = await getRoomForUser(input.roomId, user.userId);
                const state = room.status === 'waiting' ? null : await getGameState(input.roomId, user.userId);
                return { room, state };
            });
        });

        socket.on('game:roll', (payload: unknown, ack?: Ack) => {
            void acknowledge(socket, ack, async () => {
                await enforceRateLimit(user.userId);
                const input = actionSchema.parse(payload);
                const result = await applyGameAction(input.roomId, user.userId, input.expectedVersion, { type: 'roll' });
                io.to(roomChannel(input.roomId)).emit('game:state', result);
                if (result.state.status === 'completed') io.to(roomChannel(input.roomId)).emit('game:finished', result.state);
                return result;
            });
        });

        socket.on('game:move', (payload: unknown, ack?: Ack) => {
            void acknowledge(socket, ack, async () => {
                await enforceRateLimit(user.userId);
                const input = moveSchema.parse(payload);
                const result = await applyGameAction(input.roomId, user.userId, input.expectedVersion, {
                    type: 'move',
                    tokenId: input.tokenId,
                });
                io.to(roomChannel(input.roomId)).emit('game:state', result);
                if (result.state.status === 'completed') io.to(roomChannel(input.roomId)).emit('game:finished', result.state);
                return result;
            });
        });

        socket.on('game:pass', (payload: unknown, ack?: Ack) => {
            void acknowledge(socket, ack, async () => {
                await enforceRateLimit(user.userId);
                const input = actionSchema.parse(payload);
                const result = await applyGameAction(input.roomId, user.userId, input.expectedVersion, { type: 'pass' });
                io.to(roomChannel(input.roomId)).emit('game:state', result);
                return result;
            });
        });

        socket.conn.on('packet', (packet) => {
            if (packet.type === 'pong') {
                void redisClient.expire(presenceKey, 120).catch(() => undefined);
            }
        });

        socket.on('disconnect', () => {
            clearTimeout(expiryTimer);
            void (async () => {
                await redisClient.sRem(presenceKey, socket.id);
                const remainingConnections = await redisClient.sCard(presenceKey);
                if (remainingConnections !== 0) return;
                const sessions = await resumeUserRooms(user.userId);
                for (const session of sessions) {
                    io.to(roomChannel(session.room.id)).emit('game:player:presence', {
                        userId: user.userId,
                        online: false,
                    });
                }
            })().catch((error) => {
                console.error('Presence cleanup failed:', error);
            });
        });
    });

    return {
        io,
        close: async () => {
            await new Promise<void>((resolve) => io.close(() => resolve()));
            await Promise.allSettled([pubClient.quit(), subClient.quit()]);
        },
    };
};
