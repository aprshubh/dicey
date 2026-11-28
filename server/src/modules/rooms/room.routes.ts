import { Router, type Request, type Response, type NextFunction } from 'express';
import { z } from 'zod';
import { authenticate } from '../../shared/middlewares/authenticate.middleware.js';
import { rateLimiter } from '../../shared/middlewares/rate-limiter.middleware.js';
import { validate } from '../../shared/middlewares/validate.middleware.js';
import roomService from './room.service.js';

const router = Router();

const createRoomSchema = z.object({
    body: z.object({
        maxPlayers: z.number().int().min(2).max(4).optional(),
        isPrivate: z.boolean().optional(),
        teamMode: z.boolean().optional(),
        tokensToWin: z.union([z.literal(1), z.literal(4)]).optional(),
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

const createRoomLimiter = rateLimiter({ prefix: 'ratelimit:room-create', maxRequests: 10, windowSeconds: 3600 });
const joinRoomLimiter = rateLimiter({ prefix: 'ratelimit:room-join', maxRequests: 20, windowSeconds: 900 });
const gameStartLimiter = rateLimiter({ prefix: 'ratelimit:game-start', maxRequests: 10, windowSeconds: 60 });
const gameActionLimiter = rateLimiter({ prefix: 'ratelimit:game-action', maxRequests: 60, windowSeconds: 60 });
const roomReadLimiter = rateLimiter({ prefix: 'ratelimit:room-read', maxRequests: 60, windowSeconds: 60 });
const roomLeaveLimiter = rateLimiter({ prefix: 'ratelimit:room-leave', maxRequests: 20, windowSeconds: 60 });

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
    res.status(200).json({ success: true, data: { room } });
}));

router.post('/:roomId/leave', roomLeaveLimiter, validate(roomIdSchema), asyncRoute(async (req, res) => {
    const result = await roomService.leaveRoom(
        getRoomId(req),
        req.user!.userId,
    );
    res.status(200).json({ success: true, data: result });
}));

export default router;
