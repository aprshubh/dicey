import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { authenticate, rateLimiter } from '../../shared/middlewares/index.js';
import friendsService from './friends.service.js';

const router = Router();
router.use(authenticate);

const friendsReadLimiter = rateLimiter({
    windowSeconds: 60,
    maxRequests: 60,
    prefix: 'friends-read',
    keyGenerator: (req) =>
        `friends-read:${req.user?.userId || req.ip || req.socket.remoteAddress || 'unknown'}`,
});

const friendsWriteLimiter = rateLimiter({
    windowSeconds: 60,
    maxRequests: 30,
    prefix: 'friends-write',
    keyGenerator: (req) =>
        `friends-write:${req.user?.userId || req.ip || req.socket.remoteAddress || 'unknown'}`,
});

const sendRequestSchema = z
    .object({
        targetUserId: z.string().trim().min(1).max(64).optional(),
        username: z.string().trim().min(1).max(32).optional(),
    })
    .refine((val) => Boolean(val.targetUserId || val.username), {
        message: 'Provide a username or targetUserId',
    });

const sendInviteSchema = z.object({
    roomId: z.string().trim().min(1).max(64),
    friendId: z.string().trim().min(1).max(64),
});

router.get('/', friendsReadLimiter, async (req: Request, res: Response, next: NextFunction) => {
    try {
        const data = await friendsService.getOverview(req.user!.userId);
        res.status(200).json({ success: true, data });
    } catch (err) {
        next(err);
    }
});

router.get('/search', friendsReadLimiter, async (req: Request, res: Response, next: NextFunction) => {
    try {
        const q = typeof req.query.q === 'string' ? req.query.q : '';
        const users = await friendsService.searchUsers(req.user!.userId, q);
        res.status(200).json({ success: true, data: { users } });
    } catch (err) {
        next(err);
    }
});

router.post(
    '/requests',
    friendsWriteLimiter,
    async (req: Request, res: Response, next: NextFunction) => {
        try {
            const parsed = sendRequestSchema.parse(req.body);
            const result = await friendsService.sendFriendRequest(req.user!.userId, parsed);
            res.status(201).json({ success: true, data: result });
        } catch (err) {
            next(err);
        }
    },
);

router.post(
    '/requests/:requestId/accept',
    friendsWriteLimiter,
    async (req: Request, res: Response, next: NextFunction) => {
        try {
            await friendsService.acceptFriendRequest(req.user!.userId, String(req.params.requestId));
            res.status(200).json({ success: true, message: 'Friend request accepted.' });
        } catch (err) {
            next(err);
        }
    },
);

router.delete(
    '/requests/:requestId',
    friendsWriteLimiter,
    async (req: Request, res: Response, next: NextFunction) => {
        try {
            await friendsService.deleteFriendRequest(req.user!.userId, String(req.params.requestId));
            res.status(200).json({ success: true, message: 'Friend request removed.' });
        } catch (err) {
            next(err);
        }
    },
);

router.delete(
    '/:friendId',
    friendsWriteLimiter,
    async (req: Request, res: Response, next: NextFunction) => {
        try {
            await friendsService.removeFriend(req.user!.userId, String(req.params.friendId));
            res.status(200).json({ success: true, message: 'Friend removed.' });
        } catch (err) {
            next(err);
        }
    },
);

router.post(
    '/invites',
    friendsWriteLimiter,
    async (req: Request, res: Response, next: NextFunction) => {
        try {
            const parsed = sendInviteSchema.parse(req.body);
            const invite = await friendsService.sendRoomInvite(
                req.user!.userId,
                parsed.roomId,
                parsed.friendId,
            );
            res.status(201).json({ success: true, data: { invite } });
        } catch (err) {
            next(err);
        }
    },
);

router.delete(
    '/invites/:inviteId',
    friendsWriteLimiter,
    async (req: Request, res: Response, next: NextFunction) => {
        try {
            await friendsService.dismissRoomInvite(req.user!.userId, String(req.params.inviteId));
            res.status(200).json({ success: true });
        } catch (err) {
            next(err);
        }
    },
);

export const friendsRouter = router;
export default friendsRouter;
