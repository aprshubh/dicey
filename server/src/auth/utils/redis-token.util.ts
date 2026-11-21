import { createHash, randomInt } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { redisClient } from '../../config/redis.js';
import config from '../../config/config.js';
import { UnauthorizedError } from '../auth.errors.js';
import type { IRefreshTokenSession } from '../auth.types.js';

const REFRESH_TOKEN_PREFIX = 'auth:refresh:';
const USER_TOKENS_PREFIX = 'auth:user_tokens:';
const RESET_TOKEN_PREFIX = 'auth:reset:';
const EMAIL_VERIFICATION_PREFIX = 'auth:verify-email:';
const BLACKLIST_PREFIX = 'auth:blacklist:';
const USER_STATUS_PREFIX = 'auth:user_status:';

export interface IUserAuthStatus {
    isActive: boolean;
    isVerified: boolean;
    passwordChangedAt: number | null;
}

const hashToken = (token: string): string =>
    createHash('sha256').update(token).digest('hex');

const STORE_REFRESH_SESSION_SCRIPT = `
redis.call('SET', KEYS[1], ARGV[1], 'EX', ARGV[2])
redis.call('SADD', KEYS[2], ARGV[3])
redis.call('EXPIRE', KEYS[2], tonumber(ARGV[2]))
return 1
`;

const ROTATE_REFRESH_SESSION_SCRIPT = `
local existing = redis.call('GET', KEYS[1])
if not existing then
    local ids = redis.call('SMEMBERS', KEYS[2])
    for _, id in ipairs(ids) do
        redis.call('DEL', ARGV[4] .. ARGV[5] .. ':' .. id)
    end
    redis.call('DEL', KEYS[2])
    return 0
end

redis.call('DEL', KEYS[1])
redis.call('SREM', KEYS[2], ARGV[1])
redis.call('SET', KEYS[3], ARGV[2], 'EX', ARGV[3])
redis.call('SADD', KEYS[2], ARGV[6])
redis.call('EXPIRE', KEYS[2], tonumber(ARGV[3]))
return ARGV[6]
`;

const REVOKE_ALL_SESSIONS_SCRIPT = `
local ids = redis.call('SMEMBERS', KEYS[1])
for _, id in ipairs(ids) do
    redis.call('DEL', ARGV[1] .. ARGV[2] .. ':' .. id)
end
redis.call('DEL', KEYS[1])
return #ids
`;

export const storeRefreshToken = async (
    userId: string,
    tokenId: string,
    metadata: { userAgent?: string; ipAddress?: string } = {},
): Promise<void> => {
    const sessionKey = `${REFRESH_TOKEN_PREFIX}${userId}:${tokenId}`;
    const userTokensKey = `${USER_TOKENS_PREFIX}${userId}`;
    const sessionData: IRefreshTokenSession = {
        userId,
        tokenId,
        userAgent: metadata.userAgent,
        ipAddress: metadata.ipAddress,
        createdAt: new Date().toISOString(),
    };

    await redisClient.eval(STORE_REFRESH_SESSION_SCRIPT, {
        keys: [sessionKey, userTokensKey],
        arguments: [JSON.stringify(sessionData), String(config.refreshTokenExpirySeconds), tokenId],
    });
};

export const validateAndRotateRefreshToken = async (
    userId: string,
    oldTokenId: string,
    newTokenId: string,
    metadata: { userAgent?: string; ipAddress?: string } = {},
): Promise<string> => {
    const oldSessionKey = `${REFRESH_TOKEN_PREFIX}${userId}:${oldTokenId}`;
    const newSessionKey = `${REFRESH_TOKEN_PREFIX}${userId}:${newTokenId}`;
    const userTokensKey = `${USER_TOKENS_PREFIX}${userId}`;
    const sessionData: IRefreshTokenSession = {
        userId,
        tokenId: newTokenId,
        userAgent: metadata.userAgent,
        ipAddress: metadata.ipAddress,
        createdAt: new Date().toISOString(),
    };

    const result = await redisClient.eval(ROTATE_REFRESH_SESSION_SCRIPT, {
        keys: [oldSessionKey, userTokensKey, newSessionKey],
        arguments: [
            oldTokenId,
            JSON.stringify(sessionData),
            String(config.refreshTokenExpirySeconds),
            REFRESH_TOKEN_PREFIX,
            userId,
            newTokenId,
        ],
    });

    if (!result || Number(result) === 0) {
        throw new UnauthorizedError(
            'Security violation: Refresh token reuse or revocation detected. All active sessions have been terminated.',
            'TOKEN_REUSE_DETECTED',
        );
    }
    return String(result);
};

const REVOKE_REFRESH_SESSION_SCRIPT = `
redis.call('DEL', KEYS[1])
redis.call('SREM', KEYS[2], ARGV[3])
return 1
`;

export const revokeRefreshToken = async (userId: string, tokenId: string): Promise<void> => {
    const sessionKey = `${REFRESH_TOKEN_PREFIX}${userId}:${tokenId}`;
    const userTokensKey = `${USER_TOKENS_PREFIX}${userId}`;
    await redisClient.eval(REVOKE_REFRESH_SESSION_SCRIPT, {
        keys: [sessionKey, userTokensKey],
        arguments: [userId, tokenId, tokenId],
    });
};

export const revokeAllUserSessions = async (userId: string): Promise<void> => {
    await redisClient.eval(REVOKE_ALL_SESSIONS_SCRIPT, {
        keys: [`${USER_TOKENS_PREFIX}${userId}`],
        arguments: [REFRESH_TOKEN_PREFIX, userId],
    });
    await invalidateUserAuthStatus(userId);
};

export const createEmailVerificationToken = async (
    userId: string,
    expirySeconds = 900,
): Promise<string> => {
    const otp = String(randomInt(100000, 1000000));
    await redisClient.set(
        `${EMAIL_VERIFICATION_PREFIX}${hashToken(otp)}`,
        userId,
        { EX: expirySeconds },
    );
    return otp;
};

export const verifyAndConsumeEmailToken = async (rawToken: string): Promise<string> => {
    const userId = await redisClient.getDel(
        `${EMAIL_VERIFICATION_PREFIX}${hashToken(rawToken.trim())}`,
    );
    if (!userId) {
        throw new UnauthorizedError(
            'Verification OTP is invalid or has expired',
            'EMAIL_VERIFICATION_TOKEN_INVALID',
        );
    }
    return userId;
};

export const createPasswordResetToken = async (
    userId: string,
    expirySeconds = 900,
): Promise<string> => {
    const otp = String(randomInt(100000, 1000000));
    await redisClient.set(`${RESET_TOKEN_PREFIX}${hashToken(otp)}`, userId, {
        EX: expirySeconds,
    });
    return otp;
};

export const verifyAndConsumePasswordResetToken = async (rawToken: string): Promise<string> => {
    const userId = await redisClient.getDel(`${RESET_TOKEN_PREFIX}${hashToken(rawToken.trim())}`);
    if (!userId) {
        throw new UnauthorizedError(
            'Password reset OTP is invalid or has expired',
            'RESET_TOKEN_INVALID',
        );
    }
    return userId;
};

export const blacklistAccessToken = async (
    token: string,
    expirySeconds?: number,
): Promise<void> => {
    let ttl = expirySeconds;
    if (ttl === undefined) {
        try {
            const decoded = jwt.decode(token) as { exp?: number } | null;
            if (decoded && typeof decoded.exp === 'number') {
                const nowSec = Math.floor(Date.now() / 1000);
                ttl = decoded.exp - nowSec;
            }
        } catch {
            // fallback
        }
    }

    if (ttl === undefined) {
        ttl = 900;
    }

    // Token already expired naturally; no need to write to Redis
    if (ttl <= 0) {
        return;
    }

    await redisClient.set(`${BLACKLIST_PREFIX}${hashToken(token)}`, '1', {
        EX: ttl,
    });
};

export const isAccessTokenBlacklisted = async (token: string): Promise<boolean> =>
    Boolean(await redisClient.get(`${BLACKLIST_PREFIX}${hashToken(token)}`));

export const getCachedUserAuthStatus = async (
    userId: string
): Promise<IUserAuthStatus | null> => {
    const raw = await redisClient.get(`${USER_STATUS_PREFIX}${userId}`);
    if (!raw) return null;
    try {
        return JSON.parse(raw) as IUserAuthStatus;
    } catch {
        return null;
    }
};

export const setCachedUserAuthStatus = async (
    userId: string,
    status: IUserAuthStatus,
    ttlSeconds = 300
): Promise<void> => {
    await redisClient.set(`${USER_STATUS_PREFIX}${userId}`, JSON.stringify(status), {
        EX: ttlSeconds,
    });
};

export const invalidateUserAuthStatus = async (userId: string): Promise<void> => {
    await redisClient.del(`${USER_STATUS_PREFIX}${userId}`);
};
