import type { Request, Response, NextFunction } from 'express';
import { redisClient } from '../../config/redis.js';
import { ServiceUnavailableError, TooManyRequestsError } from '../errors/index.js';

export interface RateLimiterOptions {
    prefix?: string;
    maxRequests?: number;
    windowSeconds?: number;
    keyGenerator?: (req: Request) => string;
}

const INCREMENT_RATE_LIMIT_SCRIPT = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then
    redis.call('EXPIRE', KEYS[1], ARGV[1])
else
    local currentTtl = redis.call('TTL', KEYS[1])
    if currentTtl == -1 then
        redis.call('EXPIRE', KEYS[1], ARGV[1])
    end
end
local ttl = redis.call('TTL', KEYS[1])
return { count, ttl }
`;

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

    if (!Number.isInteger(maxRequests) || maxRequests < 1 ||
        !Number.isInteger(windowSeconds) || windowSeconds < 1) {
        throw new Error('Rate limiter maxRequests and windowSeconds must be positive integers');
    }

    return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        try {
            const result = await redisClient.eval(INCREMENT_RATE_LIMIT_SCRIPT, {
                keys: [keyGenerator(req)],
                arguments: [String(windowSeconds)],
            }) as [number | string, number | string];

            const current = Number(result[0]);
            const ttl = Number(result[1]);
            const retryAfter = ttl > 0 ? ttl : windowSeconds;

            res.setHeader('RateLimit-Limit', maxRequests);
            res.setHeader('RateLimit-Remaining', Math.max(0, maxRequests - current));
            res.setHeader('RateLimit-Reset', retryAfter);

            if (current > maxRequests) {
                res.setHeader('Retry-After', retryAfter);
                next(new TooManyRequestsError(
                    `Too many attempts. Please try again in ${retryAfter} seconds.`,
                    retryAfter,
                ));
                return;
            }
            next();
        } catch (error) {
            console.error('Rate limiter unavailable:', error);
            next(new ServiceUnavailableError('Authentication protection is temporarily unavailable'));
        }
    };
};
