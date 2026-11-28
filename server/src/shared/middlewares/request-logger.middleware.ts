import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import type { Request, Response, NextFunction } from 'express';

export const logEvent = (
    level: 'info' | 'warn' | 'error',
    event: string,
    meta: Record<string, unknown> = {},
): void => {
    const payload = JSON.stringify({
        ts: new Date().toISOString(),
        level,
        event,
        ...meta,
    });
    if (level === 'error') {
        console.error(payload);
    } else if (level === 'warn') {
        console.warn(payload);
    } else {
        console.log(payload);
    }
};

export const requestLogger = (req: Request, res: Response, next: NextFunction): void => {
    const requestId = randomUUID();
    const startedAt = performance.now();
    res.setHeader('X-Request-Id', requestId);

    res.on('finish', () => {
        logEvent('info', 'http_request', {
            requestId,
            method: req.method,
            path: req.path,
            statusCode: res.statusCode,
            durationMs: Math.round((performance.now() - startedAt) * 100) / 100,
        });
    });
    next();
};
