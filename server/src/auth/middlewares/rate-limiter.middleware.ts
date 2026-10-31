import type { Request, Response, NextFunction } from 'express';
import { redisClient } from '../../config/redis.js';
import { TooManyRequestsError } from '../auth.errors.js';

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
        windowSeconds = 900, // 15 minutes default
        keyGenerator = (req: Request) => {
            const ip = req.ip || req.socket.remoteAddress || 'unknown';
            return `${prefix}:${ip}`;
        },
    } = options;

    return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        try {
            const key = keyGenerator(req);
            const current = await redisClient.incr(key);

            if (current === 1) {
                await redisClient.expire(key, windowSeconds);
            }

            const ttl = await redisClient.ttl(key);
            const remaining = Math.max(0, maxRequests - current);

            res.setHeader('RateLimit-Limit', maxRequests);
            res.setHeader('RateLimit-Remaining', remaining);
            res.setHeader('RateLimit-Reset', ttl > 0 ? ttl : windowSeconds);

            if (current > maxRequests) {
                res.setHeader('Retry-After', ttl > 0 ? ttl : windowSeconds);
                throw new TooManyRequestsError(
                    `Too many attempts. Please try again in ${ttl > 0 ? ttl : windowSeconds} seconds.`,
                    ttl > 0 ? ttl : windowSeconds
                );
            }

            next();
        } catch (error) {
            if (error instanceof TooManyRequestsError) {
                next(error);
                return;
            }
            // Fail open if Redis is experiencing temporary issues so legitimate users aren't blocked
            console.warn('Rate limiter warning: Redis error, allowing request to pass:', error);
            next();
        }
    };
};
