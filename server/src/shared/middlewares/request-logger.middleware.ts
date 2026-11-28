import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import type { Request, Response, NextFunction } from 'express';

export const requestLogger = (req: Request, res: Response, next: NextFunction): void => {
    const requestId = randomUUID();
    const startedAt = performance.now();
    res.setHeader('X-Request-Id', requestId);

    res.on('finish', () => {
        console.log(JSON.stringify({
            level: 'info',
            event: 'http_request',
            requestId,
            method: req.method,
            path: req.path,
            statusCode: res.statusCode,
            durationMs: Math.round((performance.now() - startedAt) * 100) / 100,
        }));
    });
    next();
};
