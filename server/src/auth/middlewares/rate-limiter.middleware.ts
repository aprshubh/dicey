import type { Request, Response, NextFunction } from 'express';
import { redisClient } from '../../config/redis.js';
import { ServiceUnavailableError, TooManyRequestsError } from '../auth.errors.js';

export interface RateLimiterOptions {
    prefix?: string;
    maxRequests?: number;
    windowSeconds?: number;
    keyGenerator?: (req: Request) => string;
}

export const rateLimiter = (options: RateLimiterOptions = {}) => {
    const {
        prefix = 'auth:ratelimit',
        maxRequests = 5,
        windowSeconds = 900,
        keyGenerator = (req: Request) => {
            const ip = req.ip || req.socket.remoteAddress || 'unknown';
            return `${prefix}:${ip}`;
        },
    } = options;

    return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        try {
            const key = keyGenerator(req);
            const current = await redisClient.incr(key);
            if (current === 1) await redisClient.expire(key, windowSeconds);

            const ttl = await redisClient.ttl(key);
            const retryAfter = ttl > 0 ? ttl : windowSeconds;
            res.setHeader('RateLimit-Limit', maxRequests);
            res.setHeader('RateLimit-Remaining', Math.max(0, maxRequests - current));
            res.setHeader('RateLimit-Reset', retryAfter);

            if (current > maxRequests) {
                res.setHeader('Retry-After', retryAfter);
                throw new TooManyRequestsError(
                    `Too many attempts. Please try again in ${retryAfter} seconds.`,
                    retryAfter,
                );
            }
            next();
        } catch (error) {
            if (error instanceof TooManyRequestsError) {
                next(error);
                return;
            }
            console.error('Rate limiter unavailable:', error);
            next(new ServiceUnavailableError('Authentication protection is temporarily unavailable'));
        }
    };
};
