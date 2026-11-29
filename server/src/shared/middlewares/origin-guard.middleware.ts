import type { Request, Response, NextFunction } from 'express';
import config from '../../config/config.js';

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

const extractRefererOrigin = (referer?: string): string | null => {
    if (!referer) return null;
    try {
        return new URL(referer).origin;
    } catch {
        return null;
    }
};

/** Rejects cross-site state-changing browser requests to protect cookie-authenticated routes. */
export const originGuard = (req: Request, res: Response, next: NextFunction): void => {
    if (!STATE_CHANGING_METHODS.has(req.method)) {
        next();
        return;
    }

    const origin = req.get('origin');
    const fetchSite = req.get('sec-fetch-site');
    const hasAuthCookies = Boolean(req.cookies?.accessToken || req.cookies?.refreshToken);

    let originIsTrusted: boolean;
    if (origin) {
        originIsTrusted = config.allowedOrigins.includes(origin);
    } else if (config.isProduction && hasAuthCookies) {
        const refererOrigin = extractRefererOrigin(req.get('referer'));
        originIsTrusted = Boolean(refererOrigin && config.allowedOrigins.includes(refererOrigin));
    } else {
        originIsTrusted = fetchSite !== 'cross-site';
    }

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
