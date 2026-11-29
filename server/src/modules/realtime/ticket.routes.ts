import { createHash, randomBytes } from 'node:crypto';
import { Router, type Request, type Response, type NextFunction } from 'express';
import { authenticate } from '../../shared/middlewares/authenticate.middleware.js';
import { rateLimiter } from '../../shared/middlewares/rate-limiter.middleware.js';
import { redisClient } from '../../config/redis.js';

const router = Router();
const TICKET_TTL_SECONDS = 30;

router.post(
    '/ticket',
    rateLimiter({ prefix: 'ratelimit:realtime-ticket', maxRequests: 30, windowSeconds: 60 }),
    authenticate,
    rateLimiter({
        prefix: 'ratelimit:realtime-ticket:user',
        maxRequests: 30,
        windowSeconds: 60,
        keyGenerator: (req: Request) =>
            `ratelimit:realtime-ticket:user:${req.user?.userId || req.ip || req.socket.remoteAddress || 'unknown'}`,
    }),
    async (req: Request, res: Response, next: NextFunction) => {
    try {
        const ticket = randomBytes(32).toString('base64url');
        const ticketHash = createHash('sha256').update(ticket).digest('hex');
        const ticketPayload = JSON.stringify({
            userId: req.user!.userId,
            authVersion: req.user!.authVersion ?? 0,
        });
        const stored = await redisClient.set(`realtime:ticket:${ticketHash}`, ticketPayload, {
            EX: TICKET_TTL_SECONDS,
            NX: true,
        });
        if (stored !== 'OK') throw new Error('Could not allocate a WebSocket ticket.');
        res.status(201).json({
            success: true,
            data: {
                ticket,
                expiresIn: TICKET_TTL_SECONDS,
                websocketPath: '/realtime',
            },
        });
    } catch (error) {
        next(error);
    }
});

export default router;
