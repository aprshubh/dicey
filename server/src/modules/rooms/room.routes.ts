import { Router, type Request, type Response, type NextFunction } from 'express';
import { z } from 'zod';
import { authenticate } from '../../shared/middlewares/authenticate.middleware.js';
import { rateLimiter } from '../../shared/middlewares/rate-limiter.middleware.js';
import { validate } from '../../shared/middlewares/validate.middleware.js';
import roomService, { roomChatKey } from './room.service.js';
import { roomChatArchiveKey } from './room.store.js';
import { RoomReport } from './room-report.model.js';
import { getTurnIceConfig } from './turn-credentials.js';
import User from '../auth/auth.model.js';
import { invalidateUserAuthStatus, revokeAllUserSessions } from '../auth/utils/redis-token.util.js';
import { closeUserRealtimeConnections } from '../realtime/websocket.server.js';
import { redisClient } from '../../config/redis.js';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../shared/errors/index.js';
import type { RoomChatMessage } from '../realtime/websocket.handlers.js';

const router = Router();
let turnUnconfiguredWarned = false;

const createRoomSchema = z.object({
    body: z.object({
        gameType: z.enum(['ludo', 'snakes_and_ladders']).optional(),
        maxPlayers: z.number().int().min(2).max(4).optional(),
        isPrivate: z.boolean().optional(),
        teamMode: z.boolean().optional(),
        tokensToWin: z.union([z.literal(1), z.literal(4)]).optional(),
        snlEntryRule: z.enum(['classic', 'open_on_six']).optional(),
    }),
});

const joinRoomSchema = z.object({
    body: z.object({
        code: z.string().trim().regex(/^[A-Za-z0-9]{6}$/, 'Room code must contain 6 characters'),
    }),
});

const roomIdSchema = z.object({
    params: z.object({
        roomId: z.string().uuid(),
    }),
});

const reportSchema = roomIdSchema.extend({
    body: z.object({
        playerId: z.string().regex(/^[0-9a-f]{24}$/i),
        messageId: z.string().uuid().optional(),
        reason: z.enum(['harassment', 'hate', 'spam', 'other']),
    }),
});

const reportReviewSchema = z.object({
    params: z.object({ reportId: z.string().regex(/^[0-9a-f]{24}$/i) }),
});

const gameActionSchema = z.object({
    params: z.object({ roomId: z.string().uuid() }),
    body: z.object({ expectedRevision: z.number().int().nonnegative() }),
});

const moveSchema = z.object({
    params: z.object({ roomId: z.string().uuid() }),
    body: z.object({
        expectedRevision: z.number().int().nonnegative(),
        tokenId: z.string().min(1).max(128),
    }),
});

const getRoomId = (req: Request): string => {
    const value = req.params.roomId;
    return Array.isArray(value) ? (value[0] ?? '') : value;
};

const userRateLimiter = (prefix: string, maxRequests: number, windowSeconds: number) =>
    rateLimiter({
        prefix,
        maxRequests,
        windowSeconds,
        keyGenerator: (req) => `${prefix}:${req.user?.userId ?? req.ip ?? 'unknown'}`,
    });

const createRoomLimiter = userRateLimiter('ratelimit:room-create', 10, 3600);
const joinRoomLimiter = userRateLimiter('ratelimit:room-join', 20, 900);
const gameStartLimiter = userRateLimiter('ratelimit:game-start', 10, 60);
const gameActionLimiter = userRateLimiter('ratelimit:game-action', 60, 60);
const roomReadLimiter = userRateLimiter('ratelimit:room-read', 60, 60);
const roomLeaveLimiter = userRateLimiter('ratelimit:room-leave', 20, 60);
const roomReportLimiter = userRateLimiter('ratelimit:room-report', 10, 3600);

const requireModerator = async (userId: string) => {
    const user = await User.findById(userId).select('role').lean();
    if (user?.role !== 'moderator' && user?.role !== 'admin') {
        throw new ForbiddenError('Moderator access is required.');
    }
};

const asyncRoute = (
    handler: (req: Request, res: Response) => Promise<void>,
) => (req: Request, res: Response, next: NextFunction): void => {
    void handler(req, res).catch(next);
};

router.use(authenticate);

router.post('/', createRoomLimiter, validate(createRoomSchema), asyncRoute(async (req, res) => {
    const room = await roomService.createRoom(req.user!, req.body);
    res.status(201).json({ success: true, data: { room, serverTime: new Date().toISOString() } });
}));

router.post('/join', joinRoomLimiter, validate(joinRoomSchema), asyncRoute(async (req, res) => {
    const room = await roomService.joinRoom(req.user!, req.body.code);
    res.status(200).json({ success: true, data: { room, serverTime: new Date().toISOString() } });
}));

router.get('/public', roomReadLimiter, asyncRoute(async (_req, res) => {
    const rooms = await roomService.listPublicRooms(20);
    res.status(200).json({ success: true, data: { rooms, serverTime: new Date().toISOString() } });
}));

router.get('/moderation/reports', roomReadLimiter, asyncRoute(async (req, res) => {
    await requireModerator(req.user!.userId);
    const reports = await RoomReport.find({ status: 'open' }).sort({ createdAt: 1 }).limit(50).lean();
    res.json({ success: true, data: { reports } });
}));

router.patch('/moderation/reports/:reportId', roomReportLimiter, validate(reportReviewSchema), asyncRoute(async (req, res) => {
    await requireModerator(req.user!.userId);
    const report = await RoomReport.findByIdAndUpdate(req.params.reportId, {
        status: 'reviewed',
        reviewedBy: req.user!.userId,
    });
    if (!report) throw new NotFoundError('Report not found.');
    res.json({ success: true });
}));

const suspendUserSchema = z.object({
    params: z.object({
        userId: z.string().regex(/^[a-fA-F0-9]{24}$/, 'Invalid user ID'),
    }),
});

router.post('/moderation/users/:userId/suspend', roomReportLimiter, validate(suspendUserSchema), asyncRoute(async (req, res) => {
    const moderatorId = req.user!.userId;
    await requireModerator(moderatorId);
    const targetUserId = String(req.params.userId);
    if (targetUserId === moderatorId) {
        throw new BadRequestError('Moderators cannot suspend their own account.');
    }
    const updated = await User.findByIdAndUpdate(
        targetUserId,
        { $set: { isActive: false }, $inc: { authVersion: 1 } },
        { new: true },
    );
    if (!updated) throw new NotFoundError('User not found.');
    await Promise.all([
        revokeAllUserSessions(targetUserId),
        invalidateUserAuthStatus(targetUserId),
    ]);
    closeUserRealtimeConnections(targetUserId, 1008, 'Account suspended');
    res.json({ success: true, message: 'User suspended and active sessions revoked.' });
}));

router.post('/:roomId/reports', roomReportLimiter, validate(reportSchema), asyncRoute(async (req, res) => {
    const roomId = getRoomId(req);
    const reporterId = req.user!.userId;
    const { playerId, messageId, reason } = req.body as z.infer<typeof reportSchema>['body'];
    const room = await roomService.getRoomForMember(roomId, reporterId);
    if (playerId === reporterId) throw new BadRequestError('You cannot report yourself.');

    let messageText: string | undefined;
    if (messageId) {
        const [activeHistory, archivedHistory] = await Promise.all([
            redisClient.lRange(roomChatKey(roomId), -50, -1),
            redisClient.lRange(roomChatArchiveKey(roomId), -50, -1),
        ]);
        const message = [...activeHistory, ...archivedHistory]
            .map((raw) => JSON.parse(raw) as RoomChatMessage)
            .find((entry) => entry.id === messageId && entry.senderId === playerId);
        if (!message) throw new NotFoundError('This message is no longer available. You can still report the player if they are in the room.');
        messageText = message.text;
    } else if (!room.players.some((player) => player.id === playerId)) {
        throw new NotFoundError('This player is no longer in the room.');
    }
    await RoomReport.create({ roomId, reporterId, playerId, messageId, messageText, reason });
    res.status(201).json({ success: true });
}));

router.get('/:roomId', roomReadLimiter, validate(roomIdSchema), asyncRoute(async (req, res) => {
    const room = await roomService.getRoomForMember(getRoomId(req), req.user!.userId);
    res.status(200).json({ success: true, data: { room, serverTime: new Date().toISOString() } });
}));

router.get('/:roomId/voice/ice', roomReadLimiter, validate(roomIdSchema), asyncRoute(async (req, res) => {
    const userId = req.user!.userId;
    await roomService.getRoomForMember(getRoomId(req), userId);
    const { iceServers, relayConfigured } = getTurnIceConfig(userId);
    if (!relayConfigured && !turnUnconfiguredWarned) {
        turnUnconfiguredWarned = true;
        console.warn('[voice] TURN relay is not configured (TURN_URLS / TURN_SHARED_SECRET missing or invalid); clients will fall back to STUN only.');
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({ success: true, data: { iceServers, relayConfigured } });
}));

router.post('/:roomId/start', gameStartLimiter, validate(roomIdSchema), asyncRoute(async (req, res) => {
    const room = await roomService.startRoom(getRoomId(req), req.user!.userId);
    res.status(200).json({ success: true, data: { room, serverTime: new Date().toISOString() } });
}));

router.post('/:roomId/roll', gameActionLimiter, validate(gameActionSchema), asyncRoute(async (req, res) => {
    const room = await roomService.roll(
        getRoomId(req),
        req.user!.userId,
        req.body.expectedRevision,
    );
    res.status(200).json({ success: true, data: { room, serverTime: new Date().toISOString() } });
}));

router.post('/:roomId/moves', gameActionLimiter, validate(moveSchema), asyncRoute(async (req, res) => {
    const room = await roomService.move(
        getRoomId(req),
        req.user!.userId,
        req.body.tokenId,
        req.body.expectedRevision,
    );
    res.status(200).json({ success: true, data: { room, serverTime: new Date().toISOString() } });
}));

router.post('/:roomId/timeout', gameActionLimiter, validate(gameActionSchema), asyncRoute(async (req, res) => {
    const room = await roomService.timeout(
        getRoomId(req),
        req.user!.userId,
        req.body.expectedRevision,
    );
    res.status(200).json({ success: true, data: { room, serverTime: new Date().toISOString() } });
}));

router.post('/:roomId/leave', roomLeaveLimiter, validate(roomIdSchema), asyncRoute(async (req, res) => {
    const result = await roomService.leaveRoom(
        getRoomId(req),
        req.user!.userId,
    );
    res.status(200).json({ success: true, data: result });
}));

router.post('/:roomId/rematch', gameStartLimiter, validate(roomIdSchema), asyncRoute(async (req, res) => {
    const room = await roomService.requestRematch(
        getRoomId(req),
        req.user!.userId,
    );
    res.status(200).json({ success: true, data: { room, serverTime: new Date().toISOString() } });
}));

export default router;
