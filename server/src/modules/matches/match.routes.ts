import { Router, type Request, type Response, type NextFunction } from 'express';
import { z } from 'zod';
import { authenticate } from '../../shared/middlewares/authenticate.middleware.js';
import { rateLimiter } from '../../shared/middlewares/rate-limiter.middleware.js';
import { validate } from '../../shared/middlewares/validate.middleware.js';
import { getUserMatchHistory, getUserMatchStats } from './match-history.service.js';

const router = Router();
const matchReadLimiter = rateLimiter({ prefix: 'ratelimit:match-read', maxRequests: 30, windowSeconds: 60 });

const historyQuerySchema = z.object({
    query: z.object({
        page: z.coerce.number().int().min(1).default(1),
        limit: z.coerce.number().int().min(1).max(50).default(20),
    }),
});

const asyncRoute = (
    handler: (req: Request, res: Response) => Promise<void>,
) => (req: Request, res: Response, next: NextFunction): void => {
    void handler(req, res).catch(next);
};

router.use(authenticate, matchReadLimiter);

router.get('/history', validate(historyQuerySchema), asyncRoute(async (req, res) => {
    const query = (res.locals.query ?? req.query) as { page: number; limit: number };
    const result = await getUserMatchHistory(
        req.user!.userId,
        Number(query.page),
        Number(query.limit),
    );
    res.status(200).json({ success: true, data: result });
}));

router.get('/stats', asyncRoute(async (req, res) => {
    const stats = await getUserMatchStats(req.user!.userId);
    res.status(200).json({ success: true, data: { stats } });
}));

export default router;
