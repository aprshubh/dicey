import { createHash, createHmac, randomInt } from 'node:crypto';
import { redisClient } from '../../../config/redis.js';
import config from '../../../config/config.js';
import { ServiceUnavailableError, TooManyRequestsError, UnauthorizedError } from '../../../shared/errors/index.js';
import type { IRefreshTokenSession } from '../auth.types.js';

const REFRESH_TOKEN_PREFIX = 'auth:refresh:';
const REFRESH_GRACE_PREFIX = 'auth:refresh_grace:';
const USER_TOKENS_PREFIX = 'auth:user_tokens:';
const RESET_TOKEN_PREFIX = 'auth:reset:';
const EMAIL_VERIFICATION_PREFIX = 'auth:verify-email:';
const DELETE_ACCOUNT_PREFIX = 'auth:delete-account:';
const DELETE_ACCOUNT_DAILY_PREFIX = 'auth:delete-account:daily:';
const OTP_ATTEMPTS_PREFIX = 'auth:otp:attempts:';
const EMAIL_COOLDOWN_PREFIX = 'auth:email_cooldown:';
const BLACKLIST_PREFIX = 'auth:blacklist:';
const USER_STATUS_PREFIX = 'auth:user_status:';

const MAX_OTP_ATTEMPTS = 5;
const OTP_LOCKOUT_SECONDS = 900;
const EMAIL_SEND_COOLDOWN_SECONDS = 60;
export const DELETE_ACCOUNT_OTP_DAILY_LIMIT = 3;
export const DELETE_ACCOUNT_OTP_DAILY_WINDOW_SECONDS = 24 * 60 * 60;
export const DELETE_ACCOUNT_OTP_TTL_SECONDS = 10 * 60;
const DEFAULT_ACCESS_TOKEN_TTL_SECONDS = config.accessTokenExpirySeconds || 15 * 60;
const DEFAULT_REFRESH_GRACE_SECONDS = 5;
const DEFAULT_USER_STATUS_CACHE_TTL_SECONDS = 30;

export type OtpPurpose = 'verification' | 'password-reset' | 'delete-account';

export interface IUserAuthStatus {
    isActive: boolean;
    isVerified: boolean;
    authVersion: number;
    passwordChangedAt: number | null;
}

const hashToken = (token: string): string =>
    createHash('sha256').update(token).digest('hex');

const hashOtp = (purpose: OtpPurpose, userId: string, otp: string): string =>
    createHmac('sha256', config.accessTokenSecret)
        .update(`otp:${purpose}:${userId}:${otp}`)
        .digest('hex');

const CONSUME_OTP_SCRIPT = `
local stored = redis.call('GET', KEYS[1])
if not stored or stored ~= ARGV[1] then
    return 0
end
redis.call('DEL', KEYS[1])
return 1
`;

const RECORD_OTP_FAILURE_SCRIPT = `
local count = redis.call('INCR', KEYS[1])
local ttl = redis.call('TTL', KEYS[1])
if count == 1 or ttl < 0 then
    redis.call('EXPIRE', KEYS[1], tonumber(ARGV[1]))
    ttl = tonumber(ARGV[1])
end
if count >= tonumber(ARGV[2]) and KEYS[2] and KEYS[2] ~= '' then
    redis.call('DEL', KEYS[2])
end
return { count, ttl }
`;

const CONSUME_DAILY_OTP_QUOTA_SCRIPT = `
local current = tonumber(redis.call('GET', KEYS[1]) or '0')
local limit = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
if current >= limit then
    local ttl = redis.call('TTL', KEYS[1])
    if ttl < 0 then
        redis.call('EXPIRE', KEYS[1], window)
        ttl = window
    end
    return { 0, current, ttl }
end
local nextCount = redis.call('INCR', KEYS[1])
local ttl = redis.call('TTL', KEYS[1])
if nextCount == 1 or ttl < 0 then
    redis.call('EXPIRE', KEYS[1], window)
    ttl = window
end
return { 1, nextCount, ttl }
`;

const ROLLBACK_DAILY_OTP_QUOTA_SCRIPT = `
local current = tonumber(redis.call('GET', KEYS[1]) or '0')
if current <= 1 then
    redis.call('DEL', KEYS[1])
    return 0
end
return redis.call('DECR', KEYS[1])
`;

const STORE_REFRESH_SESSION_SCRIPT = `
redis.call('SET', KEYS[1], ARGV[1], 'EX', ARGV[2])
redis.call('SADD', KEYS[2], ARGV[3])
redis.call('EXPIRE', KEYS[2], tonumber(ARGV[2]))
return 1
`;

const ROTATE_REFRESH_SESSION_SCRIPT = `
local existing = redis.call('GET', KEYS[1])
if not existing then
    local graceNewId = redis.call('GET', KEYS[4])
    if graceNewId then
        redis.call('DEL', KEYS[4])
        local graceSessionKey = ARGV[4] .. ARGV[5] .. ':' .. graceNewId
        if redis.call('EXISTS', graceSessionKey) == 1 then
            return graceNewId
        end
    end
    local ids = redis.call('SMEMBERS', KEYS[2])
    for _, id in ipairs(ids) do
        redis.call('DEL', ARGV[4] .. ARGV[5] .. ':' .. id)
    end
    redis.call('DEL', KEYS[2])
    redis.call('DEL', KEYS[4])
    return 0
end

redis.call('DEL', KEYS[1])
redis.call('SREM', KEYS[2], ARGV[1])
redis.call('SET', KEYS[3], ARGV[2], 'EX', ARGV[3])
redis.call('SADD', KEYS[2], ARGV[6])
redis.call('EXPIRE', KEYS[2], tonumber(ARGV[3]))
local graceTtl = tonumber(ARGV[7])
if graceTtl and graceTtl > 0 then
    redis.call('SET', KEYS[4], ARGV[6], 'EX', graceTtl)
end
return ARGV[6]
`;

const REVOKE_ALL_SESSIONS_SCRIPT = `
local ids = redis.call('SMEMBERS', KEYS[1])
for _, id in ipairs(ids) do
    redis.call('DEL', ARGV[1] .. ARGV[2] .. ':' .. id)
    if ARGV[3] and ARGV[3] ~= '' then
        redis.call('DEL', ARGV[3] .. ARGV[2] .. ':' .. id)
    end
end
redis.call('DEL', KEYS[1])
if KEYS[2] and KEYS[2] ~= '' then
    redis.call('DEL', KEYS[2])
end
return #ids
`;

const assertRedisReady = (): void => {
    if (!redisClient.isReady) {
        throw new ServiceUnavailableError('Authentication session store is temporarily unavailable');
    }
};

export const storeRefreshToken = async (
    userId: string,
    tokenId: string,
    metadata: { userAgent?: string; ipAddress?: string } = {},
): Promise<void> => {
    assertRedisReady();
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
    graceSeconds = DEFAULT_REFRESH_GRACE_SECONDS,
): Promise<string> => {
    assertRedisReady();
    const oldSessionKey = `${REFRESH_TOKEN_PREFIX}${userId}:${oldTokenId}`;
    const newSessionKey = `${REFRESH_TOKEN_PREFIX}${userId}:${newTokenId}`;
    const userTokensKey = `${USER_TOKENS_PREFIX}${userId}`;
    const graceKey = `${REFRESH_GRACE_PREFIX}${userId}:${oldTokenId}`;
    const sessionData: IRefreshTokenSession = {
        userId,
        tokenId: newTokenId,
        userAgent: metadata.userAgent,
        ipAddress: metadata.ipAddress,
        createdAt: new Date().toISOString(),
    };

    const result = await redisClient.eval(ROTATE_REFRESH_SESSION_SCRIPT, {
        keys: [oldSessionKey, userTokensKey, newSessionKey, graceKey],
        arguments: [
            oldTokenId,
            JSON.stringify(sessionData),
            String(config.refreshTokenExpirySeconds),
            REFRESH_TOKEN_PREFIX,
            userId,
            newTokenId,
            String(graceSeconds),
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
local currentId = ARGV[1]
local userTokensKey = KEYS[2]
local refreshPrefix = ARGV[2]
local gracePrefix = ARGV[3]
local userId = ARGV[4]

redis.call('DEL', KEYS[1])
redis.call('SREM', userTokensKey, currentId)

for _ = 1, 8 do
    local graceKey = gracePrefix .. userId .. ':' .. currentId
    local nextId = redis.call('GET', graceKey)
    redis.call('DEL', graceKey)
    if not nextId then
        break
    end
    redis.call('DEL', refreshPrefix .. userId .. ':' .. nextId)
    redis.call('SREM', userTokensKey, nextId)
    currentId = nextId
end
return 1
`;

export const revokeRefreshToken = async (userId: string, tokenId: string): Promise<void> => {
    assertRedisReady();
    const sessionKey = `${REFRESH_TOKEN_PREFIX}${userId}:${tokenId}`;
    const userTokensKey = `${USER_TOKENS_PREFIX}${userId}`;
    await redisClient.eval(REVOKE_REFRESH_SESSION_SCRIPT, {
        keys: [sessionKey, userTokensKey],
        arguments: [tokenId, REFRESH_TOKEN_PREFIX, REFRESH_GRACE_PREFIX, userId],
    });
};

const deleteKeysByPattern = async (pattern: string): Promise<void> => {
    const batch: string[] = [];
    for await (const entry of redisClient.scanIterator({ MATCH: pattern, COUNT: 100 })) {
        if (Array.isArray(entry)) {
            batch.push(...entry);
        } else if (typeof entry === 'string') {
            batch.push(entry);
        }
        if (batch.length >= 100) {
            await redisClient.del(batch.splice(0, batch.length));
        }
    }
    if (batch.length > 0) {
        await redisClient.del(batch);
    }
};

export const revokeAllUserSessions = async (userId: string): Promise<void> => {
    assertRedisReady();
    await redisClient.eval(REVOKE_ALL_SESSIONS_SCRIPT, {
        keys: [`${USER_TOKENS_PREFIX}${userId}`, `${USER_STATUS_PREFIX}${userId}`],
        arguments: [REFRESH_TOKEN_PREFIX, userId, REFRESH_GRACE_PREFIX],
    });
    await deleteKeysByPattern(`${REFRESH_GRACE_PREFIX}${userId}:*`);
};

const otpKeyFor = (purpose: OtpPurpose, userId: string): string => {
    if (purpose === 'verification') return `${EMAIL_VERIFICATION_PREFIX}${userId}`;
    if (purpose === 'password-reset') return `${RESET_TOKEN_PREFIX}${userId}`;
    return `${DELETE_ACCOUNT_PREFIX}${userId}`;
};

const formatRetryDuration = (seconds: number): string => {
    if (seconds >= 3600) {
        const hours = Math.ceil(seconds / 3600);
        return `${hours} hour${hours === 1 ? '' : 's'}`;
    }
    if (seconds >= 60) {
        const minutes = Math.ceil(seconds / 60);
        return `${minutes} minute${minutes === 1 ? '' : 's'}`;
    }
    return `${seconds} second${seconds === 1 ? '' : 's'}`;
};

export const assertOtpNotLocked = async (
    purpose: OtpPurpose,
    accountKey: string,
): Promise<void> => {
    const attemptsKey = `${OTP_ATTEMPTS_PREFIX}${purpose}:${hashToken(accountKey.toLowerCase())}`;
    const raw = await redisClient.get(attemptsKey);
    if (raw && Number(raw) >= MAX_OTP_ATTEMPTS) {
        const ttl = await redisClient.ttl(attemptsKey);
        const retryAfter = ttl > 0 ? ttl : OTP_LOCKOUT_SECONDS;
        throw new TooManyRequestsError(
            `Too many incorrect OTP attempts. Please request a new code after ${retryAfter} seconds.`,
            retryAfter,
        );
    }
};

export const recordOtpFailure = async (
    purpose: OtpPurpose,
    accountKey: string,
    userId?: string,
): Promise<void> => {
    const attemptsKey = `${OTP_ATTEMPTS_PREFIX}${purpose}:${hashToken(accountKey.toLowerCase())}`;
    const otpKey = userId ? otpKeyFor(purpose, userId) : '';
    const keys = otpKey ? [attemptsKey, otpKey] : [attemptsKey];

    const result = (await redisClient.eval(RECORD_OTP_FAILURE_SCRIPT, {
        keys,
        arguments: [String(OTP_LOCKOUT_SECONDS), String(MAX_OTP_ATTEMPTS)],
    })) as [number | string, number | string];

    const count = Number(result[0]);
    const ttl = Number(result[1]);

    if (count >= MAX_OTP_ATTEMPTS) {
        const retryAfter = ttl > 0 ? ttl : OTP_LOCKOUT_SECONDS;
        throw new TooManyRequestsError(
            `Too many incorrect OTP attempts. Your code has been invalidated. Try again in ${retryAfter} seconds.`,
            retryAfter,
        );
    }
};

export const clearOtpAttempts = async (purpose: OtpPurpose, accountKey: string): Promise<void> => {
    await redisClient.del(`${OTP_ATTEMPTS_PREFIX}${purpose}:${hashToken(accountKey.toLowerCase())}`);
};

export const assertEmailSendNotOnCooldown = async (
    purpose: OtpPurpose,
    accountKey: string,
    cooldownSeconds = EMAIL_SEND_COOLDOWN_SECONDS,
): Promise<void> => {
    assertRedisReady();
    const cooldownKey = `${EMAIL_COOLDOWN_PREFIX}${purpose}:${hashToken(accountKey.trim().toLowerCase())}`;
    const acquired = await redisClient.set(cooldownKey, '1', {
        EX: cooldownSeconds,
        NX: true,
    });
    if (acquired !== 'OK') {
        const ttl = await redisClient.ttl(cooldownKey);
        const retryAfter = ttl > 0 ? ttl : cooldownSeconds;
        const purposeLabel =
            purpose === 'verification'
                ? 'verification'
                : purpose === 'password-reset'
                  ? 'password reset'
                  : 'account deletion';
        throw new TooManyRequestsError(
            `Please wait ${retryAfter} seconds before requesting another ${purposeLabel} code.`,
            retryAfter,
        );
    }
};

export const clearEmailSendCooldown = async (
    purpose: OtpPurpose,
    accountKey: string,
): Promise<void> => {
    await redisClient.del(`${EMAIL_COOLDOWN_PREFIX}${purpose}:${hashToken(accountKey.trim().toLowerCase())}`);
};

export const createEmailVerificationToken = async (
    userId: string,
    expirySeconds = 900,
): Promise<string> => {
    const otp = String(randomInt(100000, 1000000));
    const otpHash = hashOtp('verification', userId, otp);
    await redisClient.set(otpKeyFor('verification', userId), otpHash, { EX: expirySeconds });
    return otp;
};

export const verifyAndConsumeEmailToken = async (
    userId: string,
    rawToken: string,
): Promise<void> => {
    const key = otpKeyFor('verification', userId);
    const candidateHash = hashOtp('verification', userId, rawToken.trim());
    const consumed = await redisClient.eval(CONSUME_OTP_SCRIPT, {
        keys: [key],
        arguments: [candidateHash],
    });
    if (Number(consumed) !== 1) {
        throw new UnauthorizedError(
            'Verification OTP is invalid or has expired',
            'EMAIL_VERIFICATION_TOKEN_INVALID',
        );
    }
};

export const createPasswordResetToken = async (
    userId: string,
    expirySeconds = 900,
): Promise<string> => {
    const otp = String(randomInt(100000, 1000000));
    const otpHash = hashOtp('password-reset', userId, otp);
    await redisClient.set(otpKeyFor('password-reset', userId), otpHash, { EX: expirySeconds });
    return otp;
};

export const verifyAndConsumePasswordResetToken = async (
    userId: string,
    rawToken: string,
): Promise<void> => {
    const key = otpKeyFor('password-reset', userId);
    const candidateHash = hashOtp('password-reset', userId, rawToken.trim());
    const consumed = await redisClient.eval(CONSUME_OTP_SCRIPT, {
        keys: [key],
        arguments: [candidateHash],
    });
    if (Number(consumed) !== 1) {
        throw new UnauthorizedError(
            'Password reset OTP is invalid or has expired',
            'RESET_TOKEN_INVALID',
        );
    }
};

export const assertDeleteAccountOtpDailyLimitNotReached = async (
    userId: string,
    dailyLimit = DELETE_ACCOUNT_OTP_DAILY_LIMIT,
    windowSeconds = DELETE_ACCOUNT_OTP_DAILY_WINDOW_SECONDS,
): Promise<void> => {
    assertRedisReady();
    const key = `${DELETE_ACCOUNT_DAILY_PREFIX}${userId}`;
    const raw = await redisClient.get(key);
    const count = raw ? Number(raw) : 0;
    if (count >= dailyLimit) {
        const ttl = await redisClient.ttl(key);
        const retryAfter = ttl > 0 ? ttl : windowSeconds;
        throw new TooManyRequestsError(
            `You have reached the daily limit of ${dailyLimit} account deletion OTP requests. Please try again in ${formatRetryDuration(retryAfter)}.`,
            retryAfter,
        );
    }
};

export const consumeDeleteAccountOtpDailyQuota = async (
    userId: string,
    dailyLimit = DELETE_ACCOUNT_OTP_DAILY_LIMIT,
    windowSeconds = DELETE_ACCOUNT_OTP_DAILY_WINDOW_SECONDS,
): Promise<{ usedToday: number; remainingToday: number; dailyLimit: number; resetAfterSeconds: number }> => {
    assertRedisReady();
    const key = `${DELETE_ACCOUNT_DAILY_PREFIX}${userId}`;
    const result = (await redisClient.eval(CONSUME_DAILY_OTP_QUOTA_SCRIPT, {
        keys: [key],
        arguments: [String(dailyLimit), String(windowSeconds)],
    })) as [number | string, number | string, number | string];

    const allowed = Number(result[0]) === 1;
    const count = Number(result[1]);
    const ttl = Number(result[2]);
    const retryAfter = ttl > 0 ? ttl : windowSeconds;

    if (!allowed) {
        throw new TooManyRequestsError(
            `You have reached the daily limit of ${dailyLimit} account deletion OTP requests. Please try again in ${formatRetryDuration(retryAfter)}.`,
            retryAfter,
        );
    }

    return {
        usedToday: count,
        remainingToday: Math.max(0, dailyLimit - count),
        dailyLimit,
        resetAfterSeconds: retryAfter,
    };
};

export const rollbackDeleteAccountOtpDailyQuota = async (userId: string): Promise<void> => {
    if (!redisClient.isReady) return;
    const key = `${DELETE_ACCOUNT_DAILY_PREFIX}${userId}`;
    await redisClient.eval(ROLLBACK_DAILY_OTP_QUOTA_SCRIPT, {
        keys: [key],
        arguments: [],
    });
};

export const createDeleteAccountToken = async (
    userId: string,
    expirySeconds = DELETE_ACCOUNT_OTP_TTL_SECONDS,
): Promise<string> => {
    assertRedisReady();
    const otp = String(randomInt(100000, 1000000));
    const otpHash = hashOtp('delete-account', userId, otp);
    await redisClient.set(otpKeyFor('delete-account', userId), otpHash, { EX: expirySeconds });
    return otp;
};

export const verifyAndConsumeDeleteAccountToken = async (
    userId: string,
    rawToken: string,
): Promise<void> => {
    assertRedisReady();
    const key = otpKeyFor('delete-account', userId);
    const candidateHash = hashOtp('delete-account', userId, rawToken.trim());
    const consumed = await redisClient.eval(CONSUME_OTP_SCRIPT, {
        keys: [key],
        arguments: [candidateHash],
    });
    if (Number(consumed) !== 1) {
        throw new UnauthorizedError(
            'Account deletion OTP is invalid or has expired',
            'DELETE_ACCOUNT_OTP_INVALID',
        );
    }
};

export const blacklistAccessToken = async (
    token: string,
    expSeconds?: number,
): Promise<void> => {
    const nowSec = Math.floor(Date.now() / 1000);
    const fallbackTtl = config.accessTokenExpirySeconds || DEFAULT_ACCESS_TOKEN_TTL_SECONDS;
    const ttl = typeof expSeconds === 'number' ? expSeconds - nowSec : fallbackTtl;

    // Token already expired naturally; no need to write to Redis
    if (ttl <= 0) {
        return;
    }

    await redisClient.set(`${BLACKLIST_PREFIX}${hashToken(token)}`, '1', {
        EX: ttl,
    });
};

export const isAccessTokenBlacklisted = async (token: string): Promise<boolean> => {
    assertRedisReady();
    return Boolean(await redisClient.get(`${BLACKLIST_PREFIX}${hashToken(token)}`));
};

export const cleanupUserAuthRedisKeys = async (userId: string, email: string): Promise<void> => {
    if (!redisClient.isReady) return;
    await revokeAllUserSessions(userId);
    const emailHash = hashToken(email.toLowerCase());
    const directKeys = [
        otpKeyFor('verification', userId),
        otpKeyFor('password-reset', userId),
        otpKeyFor('delete-account', userId),
        `${DELETE_ACCOUNT_DAILY_PREFIX}${userId}`,
        `${OTP_ATTEMPTS_PREFIX}verification:${emailHash}`,
        `${OTP_ATTEMPTS_PREFIX}password-reset:${emailHash}`,
        `${OTP_ATTEMPTS_PREFIX}delete-account:${emailHash}`,
        `${EMAIL_COOLDOWN_PREFIX}verification:${emailHash}`,
        `${EMAIL_COOLDOWN_PREFIX}password-reset:${emailHash}`,
        `${EMAIL_COOLDOWN_PREFIX}delete-account:${emailHash}`,
        `${USER_STATUS_PREFIX}${userId}`,
    ];
    if (directKeys.length > 0) {
        await redisClient.del(directKeys);
    }
    await deleteKeysByPattern(`${REFRESH_GRACE_PREFIX}${userId}:*`);
    await deleteKeysByPattern(`${REFRESH_TOKEN_PREFIX}${userId}:*`);
};

export const getCachedUserAuthStatus = async (
    userId: string
): Promise<IUserAuthStatus | null> => {
    assertRedisReady();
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
    ttlSeconds = DEFAULT_USER_STATUS_CACHE_TTL_SECONDS
): Promise<void> => {
    assertRedisReady();
    await redisClient.set(`${USER_STATUS_PREFIX}${userId}`, JSON.stringify(status), {
        EX: ttlSeconds,
    });
};

export const invalidateUserAuthStatus = async (userId: string): Promise<void> => {
    assertRedisReady();
    await redisClient.del(`${USER_STATUS_PREFIX}${userId}`);
};
