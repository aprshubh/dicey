import type { Request, Response, NextFunction } from 'express';
import config from '../../config/config.js';

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** Rejects cross-site state-changing browser requests to protect cookie-authenticated routes. */
export const originGuard = (req: Request, res: Response, next: NextFunction): void => {
    if (!STATE_CHANGING_METHODS.has(req.method)) {
        next();
        return;
    }

    const origin = req.get('origin');
    const fetchSite = req.get('sec-fetch-site');
    const originIsTrusted = origin
        ? config.allowedOrigins.includes(origin)
        : fetchSite !== 'cross-site';

    if (!originIsTrusted) {
        res.status(403).json({
            success: false,
            message: 'Request origin is not allowed',
            code: 'ORIGIN_NOT_ALLOWED',
        });
        return;
    }
    next();
};
