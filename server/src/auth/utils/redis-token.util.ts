import { createHash, randomBytes } from 'node:crypto';
import { redisClient } from '../../config/redis.js';
import config from '../../config/config.js';
import { UnauthorizedError } from '../auth.errors.js';
import type { IRefreshTokenSession } from '../auth.types.js';

const REFRESH_TOKEN_PREFIX = 'auth:refresh:';
const USER_TOKENS_PREFIX = 'auth:user_tokens:';
const ROTATED_REFRESH_PREFIX = 'auth:refresh_grace:';
const ROTATED_REVERSE_PREFIX = 'auth:refresh_grace_reverse:';
const RESET_TOKEN_PREFIX = 'auth:reset:';
const EMAIL_VERIFICATION_PREFIX = 'auth:verify-email:';
const BLACKLIST_PREFIX = 'auth:blacklist:';

const hashToken = (token: string): string =>
    createHash('sha256').update(token).digest('hex');

const STORE_REFRESH_SESSION_SCRIPT = `
redis.call('SET', KEYS[1], ARGV[1], 'EX', ARGV[2])
redis.call('SADD', KEYS[2], ARGV[3])
redis.call('EXPIRE', KEYS[2], tonumber(ARGV[2]) + 3600)
return 1
`;

const ROTATE_REFRESH_SESSION_SCRIPT = `
local existing = redis.call('GET', KEYS[1])
if not existing then
    local rotatedTokenId = redis.call('GET', KEYS[4])
    if rotatedTokenId then
        return rotatedTokenId
    end

    local ids = redis.call('SMEMBERS', KEYS[2])
    for _, id in ipairs(ids) do
        local reverseKey = ARGV[8] .. ARGV[5] .. ':' .. id
        local previousTokenId = redis.call('GET', reverseKey)
        if previousTokenId then
            redis.call('DEL', ARGV[9] .. ARGV[5] .. ':' .. previousTokenId)
        end
        redis.call('DEL', reverseKey)
        redis.call('DEL', ARGV[4] .. ARGV[5] .. ':' .. id)
    end
    redis.call('DEL', KEYS[2])
    return 0
end

local previousTokenId = redis.call('GET', ARGV[8] .. ARGV[5] .. ':' .. ARGV[1])
if previousTokenId then
    redis.call('DEL', ARGV[9] .. ARGV[5] .. ':' .. previousTokenId)
    redis.call('DEL', ARGV[8] .. ARGV[5] .. ':' .. ARGV[1])
end

redis.call('DEL', KEYS[1])
redis.call('SREM', KEYS[2], ARGV[1])
redis.call('SET', KEYS[3], ARGV[2], 'EX', ARGV[3])
redis.call('SADD', KEYS[2], ARGV[6])
redis.call('EXPIRE', KEYS[2], tonumber(ARGV[3]) + 3600)
redis.call('SET', KEYS[4], ARGV[6], 'EX', ARGV[7])
redis.call('SET', KEYS[5], ARGV[1], 'EX', ARGV[7])
return ARGV[6]
`;

const REVOKE_ALL_SESSIONS_SCRIPT = `
local ids = redis.call('SMEMBERS', KEYS[1])
for _, id in ipairs(ids) do
    local reverseKey = ARGV[3] .. ARGV[2] .. ':' .. id
    local previousTokenId = redis.call('GET', reverseKey)
    if previousTokenId then
        redis.call('DEL', ARGV[4] .. ARGV[2] .. ':' .. previousTokenId)
    end
    redis.call('DEL', reverseKey)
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
    const graceKey = `${ROTATED_REFRESH_PREFIX}${userId}:${oldTokenId}`;
    const reverseKey = `${ROTATED_REVERSE_PREFIX}${userId}:${newTokenId}`;
    const sessionData: IRefreshTokenSession = {
        userId,
        tokenId: newTokenId,
        userAgent: metadata.userAgent,
        ipAddress: metadata.ipAddress,
        createdAt: new Date().toISOString(),
    };

    const result = await redisClient.eval(ROTATE_REFRESH_SESSION_SCRIPT, {
        keys: [oldSessionKey, userTokensKey, newSessionKey, graceKey, reverseKey],
        arguments: [
            oldTokenId,
            JSON.stringify(sessionData),
            String(config.refreshTokenExpirySeconds),
            REFRESH_TOKEN_PREFIX,
            userId,
            newTokenId,
            '3',
            ROTATED_REVERSE_PREFIX,
            ROTATED_REFRESH_PREFIX,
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
local previousTokenId = redis.call('GET', KEYS[3])
if previousTokenId then
    redis.call('DEL', ARGV[1] .. ARGV[2] .. ':' .. previousTokenId)
end
redis.call('DEL', KEYS[3])
redis.call('DEL', KEYS[1])
redis.call('SREM', KEYS[2], ARGV[3])
return 1
`;

export const revokeRefreshToken = async (userId: string, tokenId: string): Promise<void> => {
    const sessionKey = `${REFRESH_TOKEN_PREFIX}${userId}:${tokenId}`;
    const userTokensKey = `${USER_TOKENS_PREFIX}${userId}`;
    const reverseKey = `${ROTATED_REVERSE_PREFIX}${userId}:${tokenId}`;
    await redisClient.eval(REVOKE_REFRESH_SESSION_SCRIPT, {
        keys: [sessionKey, userTokensKey, reverseKey],
        arguments: [ROTATED_REFRESH_PREFIX, userId, tokenId],
    });
};

export const revokeAllUserSessions = async (userId: string): Promise<void> => {
    await redisClient.eval(REVOKE_ALL_SESSIONS_SCRIPT, {
        keys: [`${USER_TOKENS_PREFIX}${userId}`],
        arguments: [REFRESH_TOKEN_PREFIX, userId, ROTATED_REVERSE_PREFIX, ROTATED_REFRESH_PREFIX],
    });
};


export const createEmailVerificationToken = async (
    userId: string,
    expirySeconds = 24 * 60 * 60,
): Promise<string> => {
    const rawToken = randomBytes(32).toString('hex');
    await redisClient.set(
        `${EMAIL_VERIFICATION_PREFIX}${hashToken(rawToken)}`,
        userId,
        { EX: expirySeconds },
    );
    return rawToken;
};

export const verifyAndConsumeEmailToken = async (rawToken: string): Promise<string> => {
    const userId = await redisClient.getDel(
        `${EMAIL_VERIFICATION_PREFIX}${hashToken(rawToken)}`,
    );
    if (!userId) {
        throw new UnauthorizedError(
            'Email verification link is invalid or has expired',
            'EMAIL_VERIFICATION_TOKEN_INVALID',
        );
    }
    return userId;
};

export const createPasswordResetToken = async (
    userId: string,
    expirySeconds = 900,
): Promise<string> => {
    const rawToken = randomBytes(32).toString('hex');
    await redisClient.set(`${RESET_TOKEN_PREFIX}${hashToken(rawToken)}`, userId, {
        EX: expirySeconds,
    });
    return rawToken;
};

export const verifyAndConsumePasswordResetToken = async (rawToken: string): Promise<string> => {
    const userId = await redisClient.getDel(`${RESET_TOKEN_PREFIX}${hashToken(rawToken)}`);
    if (!userId) {
        throw new UnauthorizedError(
            'Password reset link is invalid or has expired',
            'RESET_TOKEN_INVALID',
        );
    }
    return userId;
};

export const blacklistAccessToken = async (
    token: string,
    expirySeconds = 900,
): Promise<void> => {
    await redisClient.set(`${BLACKLIST_PREFIX}${hashToken(token)}`, '1', {
        EX: expirySeconds,
    });
};

export const isAccessTokenBlacklisted = async (token: string): Promise<boolean> =>
    Boolean(await redisClient.get(`${BLACKLIST_PREFIX}${hashToken(token)}`));
