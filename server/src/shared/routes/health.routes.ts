import { Router, type Request, type Response } from 'express';
import mongoose from 'mongoose';
import { redisClient } from '../../config/redis.js';

const router = Router();

router.get('/health', (_req: Request, res: Response) => {
    res.status(200).json({ status: 'ok', timestamp: new Date().toISOString() });
});

router.get('/readyz', (_req: Request, res: Response) => {
    const mongoReady = mongoose.connection.readyState === 1;
    const redisReady = redisClient.isReady;
    const ready = mongoReady && redisReady;
    res.status(ready ? 200 : 503).json({
        status: ready ? 'ready' : 'not_ready',
        dependencies: { mongodb: mongoReady, redis: redisReady },
        timestamp: new Date().toISOString(),
    });
});

export default router;
