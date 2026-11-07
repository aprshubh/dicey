import { createHash, randomBytes } from 'node:crypto';
import { Router, type Request, type Response, type NextFunction } from 'express';
import { authenticate } from '../auth/middlewares/authenticate.middleware.js';
import { rateLimiter } from '../auth/middlewares/rate-limiter.middleware.js';
import { redisClient } from '../config/redis.js';

const router = Router();
const TICKET_TTL_SECONDS = 30;

router.post('/ticket', rateLimiter({ prefix: 'ratelimit:realtime-ticket', maxRequests: 30, windowSeconds: 60 }), authenticate, async (req: Request, res: Response, next: NextFunction) => {
    try {
        const ticket = randomBytes(32).toString('base64url');
        const ticketHash = createHash('sha256').update(ticket).digest('hex');
        await redisClient.set(`realtime:ticket:${ticketHash}`, req.user!.userId, {
            EX: TICKET_TTL_SECONDS,
            NX: true,
        });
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
