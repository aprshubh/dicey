import { createHash, randomBytes } from 'node:crypto';
import { redisClient } from '../../config/redis.js';
import config from '../../config/config.js';
import { UnauthorizedError } from '../auth.errors.js';
import type { IRefreshTokenSession } from '../auth.types.js';

const REFRESH_TOKEN_PREFIX = 'auth:refresh:';
const USER_TOKENS_PREFIX = 'auth:user_tokens:';
const RESET_TOKEN_PREFIX = 'auth:reset:';
const BLACKLIST_PREFIX = 'auth:blacklist:';

const hashToken = (token: string): string => {
    return createHash('sha256').update(token).digest('hex');
};

export const storeRefreshToken = async (
    userId: string,
    tokenId: string,
    metadata: { userAgent?: string; ipAddress?: string } = {}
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

    const ttl = config.refreshTokenExpirySeconds;

    await redisClient.set(sessionKey, JSON.stringify(sessionData), {
        EX: ttl,
    });

    await redisClient.sAdd(userTokensKey, tokenId);
    await redisClient.expire(userTokensKey, ttl + 3600);
};

export const validateAndRotateRefreshToken = async (
    userId: string,
    oldTokenId: string,
    newTokenId: string,
    metadata: { userAgent?: string; ipAddress?: string } = {}
): Promise<void> => {
    const oldSessionKey = `${REFRESH_TOKEN_PREFIX}${userId}:${oldTokenId}`;
    const userTokensKey = `${USER_TOKENS_PREFIX}${userId}`;

    const existingSession = await redisClient.get(oldSessionKey);

    if (!existingSession) {
        // Reuse or revocation detected! Revoke all tokens for this user for security.
        await revokeAllUserSessions(userId);
        throw new UnauthorizedError(
            'Security violation: Refresh token reuse or revocation detected. All active sessions have been terminated.',
            'TOKEN_REUSE_DETECTED'
        );
    }

    // Invalidate old token
    await redisClient.del(oldSessionKey);
    await redisClient.sRem(userTokensKey, oldTokenId);

    // Store new rotated token
    await storeRefreshToken(userId, newTokenId, metadata);
};

export const revokeRefreshToken = async (userId: string, tokenId: string): Promise<void> => {
    const sessionKey = `${REFRESH_TOKEN_PREFIX}${userId}:${tokenId}`;
    const userTokensKey = `${USER_TOKENS_PREFIX}${userId}`;

    await redisClient.del(sessionKey);
    await redisClient.sRem(userTokensKey, tokenId);
};

export const revokeAllUserSessions = async (userId: string): Promise<void> => {
    const userTokensKey = `${USER_TOKENS_PREFIX}${userId}`;
    const tokenIds = await redisClient.sMembers(userTokensKey);

    if (tokenIds.length > 0) {
        const keysToDelete = tokenIds.map((id) => `${REFRESH_TOKEN_PREFIX}${userId}:${id}`);
        await redisClient.del(keysToDelete);
    }

    await redisClient.del(userTokensKey);
};

export const createPasswordResetToken = async (userId: string, expirySeconds = 900): Promise<string> => {
    const rawToken = randomBytes(32).toString('hex');
    const tokenHash = hashToken(rawToken);
    const key = `${RESET_TOKEN_PREFIX}${tokenHash}`;

    await redisClient.set(key, userId, {
        EX: expirySeconds,
    });

    return rawToken;
};

export const verifyAndConsumePasswordResetToken = async (rawToken: string): Promise<string> => {
    const tokenHash = hashToken(rawToken);
    const key = `${RESET_TOKEN_PREFIX}${tokenHash}`;

    const userId = await redisClient.get(key);

    if (!userId) {
        throw new UnauthorizedError('Password reset link is invalid or has expired', 'RESET_TOKEN_INVALID');
    }

    // Single-use: delete immediately
    await redisClient.del(key);

    return userId;
};

export const blacklistAccessToken = async (token: string, expirySeconds = 900): Promise<void> => {
    const tokenHash = hashToken(token);
    const key = `${BLACKLIST_PREFIX}${tokenHash}`;
    await redisClient.set(key, '1', {
        EX: expirySeconds,
    });
};

export const isAccessTokenBlacklisted = async (token: string): Promise<boolean> => {
    const tokenHash = hashToken(token);
    const key = `${BLACKLIST_PREFIX}${tokenHash}`;
    const result = await redisClient.get(key);
    return Boolean(result);
};
