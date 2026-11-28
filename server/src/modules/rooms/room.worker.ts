import { randomUUID } from 'node:crypto';
import { redisClient } from '../../config/redis.js';
import { logEvent } from '../../shared/middlewares/request-logger.middleware.js';
import { roomService } from './room.service.js';

const SWEEP_LOCK_KEY = 'dicey:worker:turn-sweep-lock';

export const startTurnTimeoutWorker = (intervalMs = 1500): (() => void) => {
    const instanceId = randomUUID();
    let running = false;
    const timer = setInterval(() => {
        if (running || !redisClient.isReady) return;
        running = true;
        void (async () => {
            const acquired = await redisClient.set(SWEEP_LOCK_KEY, instanceId, {
                NX: true,
                PX: Math.max(500, intervalMs - 100),
            });
            if (acquired !== 'OK') return;
            await roomService.sweepExpiredTurns();
        })().catch((error: unknown) => {
            logEvent('error', 'turn_timeout_worker_error', {
                error: error instanceof Error ? error.message : String(error),
            });
        }).finally(() => {
            running = false;
        });
    }, intervalMs);
    timer.unref();
    return () => clearInterval(timer);
};
