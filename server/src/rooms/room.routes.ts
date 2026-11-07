import { Router, type Request, type Response, type NextFunction } from 'express';
import { z } from 'zod';
import { authenticate } from '../auth/middlewares/authenticate.middleware.js';
import { rateLimiter } from '../auth/middlewares/rate-limiter.middleware.js';
import { validate } from '../auth/middlewares/validate.middleware.js';
import roomService from './room.service.js';

const router = Router();

const createRoomSchema = z.object({
    body: z.object({
        maxPlayers: z.number().int().min(2).max(4).optional(),
        isPrivate: z.boolean().optional(),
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

const asyncRoute = (
    handler: (req: Request, res: Response) => Promise<void>,
) => (req: Request, res: Response, next: NextFunction): void => {
    void handler(req, res).catch(next);
};

router.use(authenticate);

router.post('/', rateLimiter({ prefix: 'ratelimit:room-create', maxRequests: 10, windowSeconds: 3600 }), validate(createRoomSchema), asyncRoute(async (req, res) => {
    const room = await roomService.createRoom(req.user!, req.body);
    res.status(201).json({ success: true, data: { room } });
}));

router.post('/join', rateLimiter({ prefix: 'ratelimit:room-join', maxRequests: 20, windowSeconds: 900 }), validate(joinRoomSchema), asyncRoute(async (req, res) => {
    const room = await roomService.joinRoom(req.user!, req.body.code);
    res.status(200).json({ success: true, data: { room } });
}));

router.get('/:roomId', validate(roomIdSchema), asyncRoute(async (req, res) => {
    const room = await roomService.getRoomForMember(req.params.roomId, req.user!.userId);
    res.status(200).json({ success: true, data: { room } });
}));

router.post('/:roomId/start', rateLimiter({ prefix: 'ratelimit:game-start', maxRequests: 10, windowSeconds: 60 }), validate(roomIdSchema), asyncRoute(async (req, res) => {
    const room = await roomService.startRoom(req.params.roomId, req.user!.userId);
    res.status(200).json({ success: true, data: { room } });
}));

router.post('/:roomId/roll', rateLimiter({ prefix: 'ratelimit:game-roll', maxRequests: 60, windowSeconds: 60 }), validate(gameActionSchema), asyncRoute(async (req, res) => {
    const room = await roomService.roll(
        req.params.roomId,
        req.user!.userId,
        req.body.expectedRevision,
    );
    res.status(200).json({ success: true, data: { room } });
}));

router.post('/:roomId/moves', rateLimiter({ prefix: 'ratelimit:game-move', maxRequests: 60, windowSeconds: 60 }), validate(moveSchema), asyncRoute(async (req, res) => {
    const room = await roomService.move(
        req.params.roomId,
        req.user!.userId,
        req.body.tokenId,
        req.body.expectedRevision,
    );
    res.status(200).json({ success: true, data: { room } });
}));

export default router;
