import { randomUUID } from 'node:crypto';
import { redisClient } from '../../config/redis.js';
import { logEvent } from '../../shared/middlewares/request-logger.middleware.js';
import { roomService } from './room.service.js';

const SWEEP_LOCK_KEY = 'dicey:worker:turn-sweep-lock';
const SWEEP_LOCK_TTL_MS = 10_000;

const RELEASE_LOCK_SCRIPT = `
if redis.call('GET', KEYS[1]) == ARGV[1] then
    return redis.call('DEL', KEYS[1])
end
return 0
`;

export const startTurnTimeoutWorker = (intervalMs = 1500): (() => void) => {
    const instanceId = randomUUID();
    let running = false;
    const timer = setInterval(() => {
        if (running || !redisClient.isReady) return;
        running = true;
        void (async () => {
            const lockToken = `${instanceId}:${randomUUID()}`;
            const acquired = await redisClient.set(SWEEP_LOCK_KEY, lockToken, {
                NX: true,
                PX: SWEEP_LOCK_TTL_MS,
            });
            if (acquired !== 'OK') return;
            try {
                await roomService.sweepExpiredTurns();
            } finally {
                await redisClient
                    .eval(RELEASE_LOCK_SCRIPT, {
                        keys: [SWEEP_LOCK_KEY],
                        arguments: [lockToken],
                    })
                    .catch(() => {});
            }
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
