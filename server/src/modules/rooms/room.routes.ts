import { Router, type Request, type Response, type NextFunction } from 'express';
import { z } from 'zod';
import { authenticate } from '../../shared/middlewares/authenticate.middleware.js';
import { rateLimiter } from '../../shared/middlewares/rate-limiter.middleware.js';
import { validate } from '../../shared/middlewares/validate.middleware.js';
import roomService from './room.service.js';

const router = Router();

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

router.get('/:roomId', roomReadLimiter, validate(roomIdSchema), asyncRoute(async (req, res) => {
    const room = await roomService.getRoomForMember(getRoomId(req), req.user!.userId);
    res.status(200).json({ success: true, data: { room, serverTime: new Date().toISOString() } });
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
