import { roomService } from './room.service.js';

export const startTurnTimeoutWorker = (intervalMs = 1500): (() => void) => {
    let running = false;
    const timer = setInterval(() => {
        if (running) return;
        running = true;
        void roomService.sweepExpiredTurns().catch((error: unknown) => {
            console.error('Turn timeout worker error:', error);
        }).finally(() => {
            running = false;
        });
    }, intervalMs);
    timer.unref();
    return () => clearInterval(timer);
};
