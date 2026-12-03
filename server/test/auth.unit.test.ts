import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { redisClient } from '../src/config/redis.js';
import User from '../src/modules/auth/auth.model.js';
import authService from '../src/modules/auth/auth.service.js';
import { authController, getCookieOptions, isMobileClient } from '../src/modules/auth/auth.controller.js';
import {
    ServiceUnavailableError,
    TooManyRequestsError,
    UnauthorizedError,
} from '../src/shared/errors/index.js';
import {
    assertDeleteAccountOtpDailyLimitNotReached,
    assertEmailSendNotOnCooldown,
    assertOtpNotLocked,
    blacklistAccessToken,
    cleanupUserAuthRedisKeys,
    clearEmailSendCooldown,
    consumeDeleteAccountOtpDailyQuota,
    createDeleteAccountToken,
    createEmailVerificationToken,
    createPasswordResetToken,
    DELETE_ACCOUNT_OTP_DAILY_LIMIT,
    getCachedUserAuthStatus,
    isAccessTokenBlacklisted,
    recordOtpFailure,
    revokeAllUserSessions,
    revokeRefreshToken,
    rollbackDeleteAccountOtpDailyQuota,
    setCachedUserAuthStatus,
    storeRefreshToken,
    validateAndRotateRefreshToken,
    verifyAndConsumeDeleteAccountToken,
    verifyAndConsumeEmailToken,
} from '../src/modules/auth/utils/redis-token.util.js';
import { generateRefreshToken } from '../src/modules/auth/utils/token.util.js';
import {
    registerSchema,
    updateProfileSchema,
    checkUsernameSchema,
    confirmDeleteAccountSchema,
} from '../src/modules/auth/auth.validator.js';

// In-memory Redis mock supporting GET, SET, DEL, EXISTS, INCR, EXPIRE, TTL, KEYS, SADD, SREM, SMEMBERS, and Lua scripts
class InMemoryRedis {
    public kv = new Map<string, { value: string; expiresAt: number | null }>();
    public sets = new Map<string, { members: Set<string>; expiresAt: number | null }>();
    public isReady = true;

    private isExpired(expiresAt: number | null): boolean {
        return expiresAt !== null && Date.now() >= expiresAt;
    }

    private cleanKey(key: string): void {
        const item = this.kv.get(key);
        if (item && this.isExpired(item.expiresAt)) this.kv.delete(key);
        const setItem = this.sets.get(key);
        if (setItem && this.isExpired(setItem.expiresAt)) this.sets.delete(key);
    }

    get(key: string): string | null {
        this.cleanKey(key);
        return this.kv.get(key)?.value ?? null;
    }

    set(key: string, value: string, exSeconds?: number): void {
        const expiresAt = exSeconds && exSeconds > 0 ? Date.now() + exSeconds * 1000 : null;
        this.kv.set(key, { value, expiresAt });
    }

    del(keys: string | string[]): number {
        const list = Array.isArray(keys) ? keys : [keys];
        let count = 0;
        for (const k of list) {
            if (this.kv.delete(k)) count += 1;
            if (this.sets.delete(k)) count += 1;
        }
        return count;
    }

    exists(key: string): number {
        this.cleanKey(key);
        return this.kv.has(key) || this.sets.has(key) ? 1 : 0;
    }

    incr(key: string): number {
        this.cleanKey(key);
        const existing = this.kv.get(key);
        const next = (existing ? Number(existing.value) : 0) + 1;
        this.kv.set(key, { value: String(next), expiresAt: existing?.expiresAt ?? null });
        return next;
    }

    expire(key: string, seconds: number): void {
        this.cleanKey(key);
        const expiresAt = Date.now() + seconds * 1000;
        const item = this.kv.get(key);
        if (item) item.expiresAt = expiresAt;
        const setItem = this.sets.get(key);
        if (setItem) setItem.expiresAt = expiresAt;
    }

    ttl(key: string): number {
        this.cleanKey(key);
        const exp = this.kv.get(key)?.expiresAt ?? this.sets.get(key)?.expiresAt;
        if (exp === undefined) return -2;
        if (exp === null) return -1;
        return Math.max(1, Math.ceil((exp - Date.now()) / 1000));
    }

    sadd(key: string, member: string): void {
        this.cleanKey(key);
        let setItem = this.sets.get(key);
        if (!setItem) {
            setItem = { members: new Set(), expiresAt: null };
            this.sets.set(key, setItem);
        }
        setItem.members.add(member);
    }

    srem(key: string, member: string): void {
        this.cleanKey(key);
        this.sets.get(key)?.members.delete(member);
    }

    smembers(key: string): string[] {
        this.cleanKey(key);
        return [...(this.sets.get(key)?.members ?? [])];
    }

    keys(pattern: string): string[] {
        const prefix = pattern.endsWith('*') ? pattern.slice(0, -1) : pattern;
        const all = new Set<string>([...this.kv.keys(), ...this.sets.keys()]);
        const matches: string[] = [];
        for (const k of all) {
            this.cleanKey(k);
            if ((this.kv.has(k) || this.sets.has(k)) && k.startsWith(prefix)) {
                matches.push(k);
            }
        }
        return matches;
    }

    eval(script: string, options: { keys: string[]; arguments: string[] }): unknown {
        const KEYS = options.keys;
        const ARGV = options.arguments;

        // 1. STORE_REFRESH_SESSION_SCRIPT
        if (script.includes("redis.call('SADD', KEYS[2], ARGV[3])")) {
            this.set(KEYS[0], ARGV[0], Number(ARGV[1]));
            this.sadd(KEYS[1], ARGV[2]);
            this.expire(KEYS[1], Number(ARGV[1]));
            return 1;
        }

        // 2. ROTATE_REFRESH_SESSION_SCRIPT
        if (script.includes('local graceNewId = redis.call')) {
            const existing = this.get(KEYS[0]);
            if (!existing) {
                const graceNewId = this.get(KEYS[3]);
                if (graceNewId) {
                    this.del(KEYS[3]);
                    const graceSessionKey = `${ARGV[3]}${ARGV[4]}:${graceNewId}`;
                    if (this.exists(graceSessionKey) === 1) {
                        return graceNewId;
                    }
                }
                const ids = this.smembers(KEYS[1]);
                for (const id of ids) {
                    this.del(`${ARGV[3]}${ARGV[4]}:${id}`);
                }
                this.del(KEYS[1]);
                this.del(KEYS[3]);
                return 0;
            }
            this.del(KEYS[0]);
            this.srem(KEYS[1], ARGV[0]);
            this.set(KEYS[2], ARGV[1], Number(ARGV[2]));
            this.sadd(KEYS[1], ARGV[5]);
            this.expire(KEYS[1], Number(ARGV[2]));
            const graceTtl = Number(ARGV[6]);
            if (graceTtl && graceTtl > 0) {
                this.set(KEYS[3], ARGV[5], graceTtl);
            }
            return ARGV[5];
        }

        // 3. RECORD_OTP_FAILURE_SCRIPT
        if (script.includes("local count = redis.call('INCR', KEYS[1])")) {
            const count = this.incr(KEYS[0]);
            let ttl = this.ttl(KEYS[0]);
            if (count === 1 || ttl < 0) {
                this.expire(KEYS[0], Number(ARGV[0]));
                ttl = Number(ARGV[0]);
            }
            if (count >= Number(ARGV[1]) && KEYS[1]) {
                this.del(KEYS[1]);
            }
            return [count, ttl];
        }

        // 4. CONSUME_OTP_SCRIPT
        if (script.includes('if not stored or stored ~= ARGV[1]')) {
            const stored = this.get(KEYS[0]);
            if (!stored || stored !== ARGV[0]) return 0;
            this.del(KEYS[0]);
            return 1;
        }

        // 4b. CONSUME_DAILY_OTP_QUOTA_SCRIPT
        if (script.includes("local nextCount = redis.call('INCR', KEYS[1])")) {
            const current = Number(this.get(KEYS[0]) ?? '0');
            const limit = Number(ARGV[0]);
            const window = Number(ARGV[1]);
            if (current >= limit) {
                let ttl = this.ttl(KEYS[0]);
                if (ttl < 0) {
                    this.expire(KEYS[0], window);
                    ttl = window;
                }
                return [0, current, ttl];
            }
            const nextCount = this.incr(KEYS[0]);
            let ttl = this.ttl(KEYS[0]);
            if (nextCount === 1 || ttl < 0) {
                this.expire(KEYS[0], window);
                ttl = window;
            }
            return [1, nextCount, ttl];
        }

        // 4c. ROLLBACK_DAILY_OTP_QUOTA_SCRIPT
        if (script.includes("return redis.call('DECR', KEYS[1])")) {
            const current = Number(this.get(KEYS[0]) ?? '0');
            if (current <= 1) {
                this.del(KEYS[0]);
                return 0;
            }
            const item = this.kv.get(KEYS[0]);
            const next = current - 1;
            this.kv.set(KEYS[0], { value: String(next), expiresAt: item?.expiresAt ?? null });
            return next;
        }

        // 5. REVOKE_ALL_SESSIONS_SCRIPT
        if (script.includes('return #ids')) {
            const ids = this.smembers(KEYS[0]);
            for (const id of ids) {
                this.del(`${ARGV[0]}${ARGV[1]}:${id}`);
                if (ARGV[2]) {
                    this.del(`${ARGV[2]}${ARGV[1]}:${id}`);
                }
            }
            this.del(KEYS[0]);
            if (KEYS[1]) {
                this.del(KEYS[1]);
            }
            return ids.length;
        }

        // 6. REVOKE_REFRESH_SESSION_SCRIPT
        if (script.includes('for _ = 1, 8 do')) {
            let currentId = ARGV[0];
            const userTokensKey = KEYS[1];
            const refreshPrefix = ARGV[1];
            const gracePrefix = ARGV[2];
            const userId = ARGV[3];

            this.del(KEYS[0]);
            this.srem(userTokensKey, currentId);

            for (let i = 0; i < 8; i += 1) {
                const graceKey = `${gracePrefix}${userId}:${currentId}`;
                const nextId = this.get(graceKey);
                this.del(graceKey);
                if (!nextId) break;
                this.del(`${refreshPrefix}${userId}:${nextId}`);
                this.srem(userTokensKey, nextId);
                currentId = nextId;
            }
            return 1;
        }

        throw new Error(`Unsupported Lua script in unit test mock: ${script}`);
    }
}

const runAuthUnitTests = async () => {
    console.log('--- STARTING AUTH HARDENING UNIT TESTS ---');
    const mockRedis = new InMemoryRedis();

    // Patch redisClient methods onto mockRedis
    Object.defineProperty(redisClient, 'isReady', {
        get: () => mockRedis.isReady,
        configurable: true,
    });
    redisClient.get = (async (key: string) => mockRedis.get(key)) as typeof redisClient.get;
    redisClient.set = (async (key: string, value: string, opts?: { EX?: number; NX?: boolean }) => {
        if (opts?.NX && mockRedis.exists(key) === 1) {
            return null;
        }
        mockRedis.set(key, value, opts?.EX);
        return 'OK';
    }) as unknown as typeof redisClient.set;
    redisClient.del = (async (keys: string | string[]) => mockRedis.del(keys)) as unknown as typeof redisClient.del;
    redisClient.ttl = (async (key: string) => mockRedis.ttl(key)) as unknown as typeof redisClient.ttl;
    redisClient.keys = (async (pattern: string) => mockRedis.keys(pattern)) as unknown as typeof redisClient.keys;
    redisClient.scanIterator = ((options?: { MATCH?: string }) => {
        const matches = mockRedis.keys(options?.MATCH ?? '*');
        return (async function* () {
            if (matches.length > 0) yield matches;
        })();
    }) as unknown as typeof redisClient.scanIterator;
    redisClient.eval = (async (script: string, options: { keys: string[]; arguments: string[] }) =>
        mockRedis.eval(script, options)) as unknown as typeof redisClient.eval;

    // 1. Concurrent refresh-token rotation grace period vs theft detection
    const userId = '507f1f77bcf86cd799439011';
    await storeRefreshToken(userId, 'jti-1');
    await storeRefreshToken(userId, 'other-device-jti');

    // Request A rotates jti-1 -> jti-2
    const rotatedA = await validateAndRotateRefreshToken(userId, 'jti-1', 'jti-2', {}, 10);
    assert.equal(rotatedA, 'jti-2');

    // Concurrent Request B arrives with jti-1 within the grace window -> gets jti-2 without revoking sessions
    const rotatedB = await validateAndRotateRefreshToken(userId, 'jti-1', 'jti-2-ignored', {}, 5);
    assert.equal(rotatedB, 'jti-2', 'Concurrent refresh within grace window must return the newly rotated tokenId');
    assert.equal(mockRedis.exists(`auth:refresh:${userId}:other-device-jti`), 1, 'Other device session must remain intact');

    // A second replay of jti-1 within the grace window MUST fail (single-use grace key) and revoke all sessions
    await assert.rejects(
        () => validateAndRotateRefreshToken(userId, 'jti-1', 'jti-replay-2', {}, 5),
        (err: unknown) => err instanceof UnauthorizedError && err.code === 'TOKEN_REUSE_DETECTED'
    );
    assert.equal(mockRedis.exists(`auth:refresh:${userId}:jti-2`), 0, 'Active session must be revoked on repeated grace replay');
    assert.equal(mockRedis.exists(`auth:refresh:${userId}:other-device-jti`), 0, 'All user device sessions must be revoked on repeated grace replay');

    // Re-seed and verify reuse after subsequent rotation also revokes all sessions
    await storeRefreshToken(userId, 'jti-10');
    await storeRefreshToken(userId, 'other-device-jti');
    const rotated11 = await validateAndRotateRefreshToken(userId, 'jti-10', 'jti-11', {}, 5);
    assert.equal(rotated11, 'jti-11');
    const rotated12 = await validateAndRotateRefreshToken(userId, 'jti-11', 'jti-12', {}, 5);
    assert.equal(rotated12, 'jti-12');
    await assert.rejects(
        () => validateAndRotateRefreshToken(userId, 'jti-10', 'jti-attacker', {}, 5),
        (err: unknown) => err instanceof UnauthorizedError && err.code === 'TOKEN_REUSE_DETECTED'
    );
    assert.equal(mockRedis.exists(`auth:refresh:${userId}:jti-12`), 0, 'Active session must be revoked on token reuse');
    assert.equal(mockRedis.exists(`auth:refresh:${userId}:other-device-jti`), 0, 'All user device sessions must be revoked on token reuse');
    console.log('✓ Refresh-token single-use grace window & reuse theft detection passed');

    // 2. Peppered OTP hashing & atomic 5-attempt lockout
    const otp = await createEmailVerificationToken(userId, 900);
    const plainSha256 = createHash('sha256').update(otp).digest('hex');
    const storedOtpHash = mockRedis.get(`auth:verify-email:${userId}`);
    assert.ok(storedOtpHash);
    assert.notEqual(storedOtpHash, plainSha256, 'Stored OTP hash must use server-side HMAC pepper, not plain SHA-256');

    const testEmail = 'lockout@example.com';
    for (let i = 1; i <= 4; i += 1) {
        await recordOtpFailure('verification', testEmail, userId);
        await assertOtpNotLocked('verification', testEmail);
    }
    assert.equal(mockRedis.exists(`auth:verify-email:${userId}`), 1, 'OTP remains active before 5th failure');

    await assert.rejects(
        () => recordOtpFailure('verification', testEmail, userId),
        (err: unknown) => err instanceof TooManyRequestsError && err.statusCode === 429
    );
    assert.equal(mockRedis.exists(`auth:verify-email:${userId}`), 0, '5th failure must atomically delete active OTP');
    await assert.rejects(
        () => assertOtpNotLocked('verification', testEmail),
        (err: unknown) => err instanceof TooManyRequestsError && err.statusCode === 429
    );
    console.log('✓ Peppered OTP storage & atomic Lua 5-attempt lockout passed');

    // 3. OTP consumption & resend invalidation
    await cleanupUserAuthRedisKeys(userId, testEmail);
    const firstOtp = await createEmailVerificationToken(userId, 900);
    const secondOtp = await createEmailVerificationToken(userId, 900);
    if (firstOtp !== secondOtp) {
        await assert.rejects(
            () => verifyAndConsumeEmailToken(userId, firstOtp),
            (err: unknown) => err instanceof UnauthorizedError && err.code === 'EMAIL_VERIFICATION_TOKEN_INVALID'
        );
    }
    await verifyAndConsumeEmailToken(userId, secondOtp);
    await assert.rejects(
        () => verifyAndConsumeEmailToken(userId, secondOtp),
        (err: unknown) => err instanceof UnauthorizedError && err.code === 'EMAIL_VERIFICATION_TOKEN_INVALID'
    );
    console.log('✓ Single-use OTP consumption & resend invalidation passed');

    // 4. Account enumeration prevention on forgotPassword and resendVerification
    const origFindOne = User.findOne;
    try {
        // Nonexistent user
        User.findOne = (() => Promise.resolve(null)) as unknown as typeof User.findOne;
        const forgotMissing = await authService.forgotPassword('nobody@example.com');
        const resendMissing = await authService.resendVerification('nobody@example.com');

        // Existing active unverified user
        User.findOne = (() =>
            Promise.resolve({
                id: userId,
                email: 'someone@example.com',
                isActive: true,
                isVerified: false,
            })) as unknown as typeof User.findOne;
        const forgotExisting = await authService.forgotPassword('someone@example.com');
        const resendUnverified = await authService.resendVerification('someone@example.com');

        // Existing verified user
        User.findOne = (() =>
            Promise.resolve({
                id: userId,
                email: 'verified@example.com',
                isActive: true,
                isVerified: true,
            })) as unknown as typeof User.findOne;
        const resendVerified = await authService.resendVerification('verified@example.com');

        assert.equal(forgotMissing.message, forgotExisting.message, 'forgotPassword message must not leak account existence');
        assert.equal(resendMissing.message, resendUnverified.message, 'resendVerification message must not leak account existence');
        assert.equal(resendMissing.message, resendVerified.message, 'resendVerification message must not leak verified state');
    } finally {
        User.findOne = origFindOne;
        await clearEmailSendCooldown('password-reset', 'nobody@example.com');
        await clearEmailSendCooldown('verification', 'nobody@example.com');
        await clearEmailSendCooldown('password-reset', 'someone@example.com');
        await clearEmailSendCooldown('verification', 'someone@example.com');
        await clearEmailSendCooldown('verification', 'verified@example.com');
    }
    console.log('✓ Account enumeration prevention on forgotPassword & resendVerification passed');

    // 4b. AUTH-02: Refresh token validates authVersion against DB before Redis rotation
    const origFindById = User.findById;
    try {
        await storeRefreshToken(userId, 'stale-av-jti');
        const staleRefreshJwt = generateRefreshToken(
            {
                userId,
                email: 'someone@example.com',
                role: 'user',
                authVersion: 2,
            },
            'stale-av-jti',
        );
        User.findById = (() => ({
            select: () =>
                Promise.resolve({
                    id: userId,
                    email: 'someone@example.com',
                    role: 'user',
                    isActive: true,
                    isVerified: true,
                    authVersion: 3,
                }),
        })) as unknown as typeof User.findById;

        await assert.rejects(
            () => authService.refreshTokens(staleRefreshJwt),
            (err: unknown) => err instanceof UnauthorizedError && err.code === 'SESSION_REVOKED',
            'Refresh token with stale authVersion must be rejected even if Redis session exists',
        );
        assert.equal(
            mockRedis.exists(`auth:refresh:${userId}:stale-av-jti`),
            0,
            'Stale authVersion refresh token session must be revoked from Redis',
        );
    } finally {
        User.findById = origFindById;
    }
    console.log('✓ Refresh token authVersion validation against database passed');

    // 5. Production cookie attributes & Redis unavailability (503)
    const prodCookies = getCookieOptions(900_000, true);
    assert.equal(prodCookies.httpOnly, true);
    assert.equal(prodCookies.secure, true);
    assert.equal(prodCookies.sameSite, 'lax');
    assert.equal(prodCookies.path, '/');

    await createPasswordResetToken(userId, 900);
    await cleanupUserAuthRedisKeys(userId, testEmail);
    assert.equal(mockRedis.exists(`auth:reset:${userId}`), 0, 'cleanupUserAuthRedisKeys must remove reset tokens');

    mockRedis.isReady = false;
    await assert.rejects(
        () => storeRefreshToken(userId, 'jti-down'),
        (err: unknown) => err instanceof ServiceUnavailableError && err.statusCode === 503
    );
    mockRedis.isReady = true;
    console.log('✓ Production cookie options, Redis cleanup & 503 unavailability handling passed');

    // 6. AUTH-04: Concurrent refresh + logout race revokes successor session and grace mapping
    await storeRefreshToken(userId, 'race-jti-1');
    const raceRotated = await validateAndRotateRefreshToken(userId, 'race-jti-1', 'race-jti-2', {}, 10);
    assert.equal(raceRotated, 'race-jti-2');
    assert.equal(mockRedis.exists(`auth:refresh:${userId}:race-jti-2`), 1);
    assert.equal(mockRedis.exists(`auth:refresh_grace:${userId}:race-jti-1`), 1);

    // Tab B logs out using the pre-rotation token 'race-jti-1'
    await revokeRefreshToken(userId, 'race-jti-1');
    assert.equal(mockRedis.exists(`auth:refresh:${userId}:race-jti-2`), 0, 'Successor refresh session must be revoked when old token in grace window is logged out');
    assert.equal(mockRedis.exists(`auth:refresh_grace:${userId}:race-jti-1`), 0, 'Grace mapping must be deleted on logout');
    console.log('✓ Concurrent refresh + logout session-family race protection passed');

    // 7. AUTH-03: Atomic user status cache invalidation during revokeAllUserSessions
    await setCachedUserAuthStatus(userId, {
        isActive: true,
        isVerified: true,
        authVersion: 3,
        passwordChangedAt: null,
    });
    await storeRefreshToken(userId, 'sess-1');
    assert.ok(await getCachedUserAuthStatus(userId));
    await revokeAllUserSessions(userId);
    assert.equal(await getCachedUserAuthStatus(userId), null, 'revokeAllUserSessions must atomically delete cached user auth status');
    console.log('✓ Atomic user-status cache invalidation passed');

    // 8. AUTH-06: Password 72-byte UTF-8 bcrypt limit enforcement
    const valid72Ascii = `Aa1!${'x'.repeat(68)}`;
    assert.equal(Buffer.byteLength(valid72Ascii, 'utf8'), 72);
    assert.equal(
        registerSchema.safeParse({
            body: { name: 'Tester', email: 'test@example.com', password: valid72Ascii },
        }).success,
        true,
        '72-byte ASCII password must be accepted'
    );

    const invalid73Ascii = `Aa1!${'x'.repeat(69)}`;
    assert.equal(
        registerSchema.safeParse({
            body: { name: 'Tester', email: 'test@example.com', password: invalid73Ascii },
        }).success,
        false,
        '73-byte ASCII password must be rejected'
    );

    // Multi-byte UTF-8 password: 30 characters total, but 26 * 4 + 4 = 108 UTF-8 bytes (> 72 bytes)
    const multiByteOver72 = `Aa1!${'🎲'.repeat(20)}`;
    assert.ok(multiByteOver72.length <= 72, 'Character count is under 72');
    assert.ok(Buffer.byteLength(multiByteOver72, 'utf8') > 72, 'UTF-8 byte count exceeds 72');
    assert.equal(
        registerSchema.safeParse({
            body: { name: 'Tester', email: 'test@example.com', password: multiByteOver72 },
        }).success,
        false,
        'Password exceeding 72 UTF-8 bytes must be rejected even if character length <= 72'
    );
    console.log('✓ bcrypt 72-byte UTF-8 password validation passed');

    // 9. AUTH-07: Per-account email resend/reset cooldown
    const cooldownEmail = 'cooldown-target@example.com';
    await clearEmailSendCooldown('verification', cooldownEmail);
    await assertEmailSendNotOnCooldown('verification', cooldownEmail, 60);
    await assert.rejects(
        () => assertEmailSendNotOnCooldown('verification', cooldownEmail, 60),
        (err: unknown) => err instanceof TooManyRequestsError && err.statusCode === 429,
        'Second immediate resend for the same account must be blocked by per-account cooldown'
    );
    await clearEmailSendCooldown('verification', cooldownEmail);
    console.log('✓ Per-account email resend/reset cooldown passed');

    // 10. Finding 3: Access-token blacklist honors actual JWT exp beyond 15 minutes
    const longLivedToken = 'long-lived-jwt-token';
    const thirtyMinutesFromNow = Math.floor(Date.now() / 1000) + 30 * 60;
    await blacklistAccessToken(longLivedToken, thirtyMinutesFromNow);
    assert.equal(await isAccessTokenBlacklisted(longLivedToken), true);
    const blacklistHash = createHash('sha256').update(longLivedToken).digest('hex');
    const blacklistTtl = mockRedis.ttl(`auth:blacklist:${blacklistHash}`);
    assert.ok(blacklistTtl > 15 * 60, `Blacklist TTL (${blacklistTtl}s) must retain entry until full 30m JWT expiration`);
    console.log('✓ Access-token blacklist TTL matches full JWT expiration');

    // 11. Finding 03: Resending verification or password reset OTP clears 5-attempt lockout while enforcing cooldown
    const lockedUserEmail = 'locked-otp@example.com';
    await cleanupUserAuthRedisKeys(userId, lockedUserEmail);
    await createEmailVerificationToken(userId, 900);
    for (let i = 1; i <= 4; i += 1) {
        await recordOtpFailure('verification', lockedUserEmail, userId);
    }
    await assert.rejects(
        () => recordOtpFailure('verification', lockedUserEmail, userId),
        (err: unknown) => err instanceof TooManyRequestsError && err.statusCode === 429,
    );
    await assert.rejects(
        () => assertOtpNotLocked('verification', lockedUserEmail),
        (err: unknown) => err instanceof TooManyRequestsError && err.statusCode === 429,
    );

    const origFindOneForResend = User.findOne;
    try {
        User.findOne = (() =>
            Promise.resolve({
                id: userId,
                email: lockedUserEmail,
                isActive: true,
                isVerified: false,
            })) as unknown as typeof User.findOne;

        const resent = await authService.resendVerification(lockedUserEmail);
        assert.ok(resent.verificationToken, 'Resend issues a fresh verification token');
        await assertOtpNotLocked('verification', lockedUserEmail);
        await verifyAndConsumeEmailToken(userId, resent.verificationToken!);
    } finally {
        User.findOne = origFindOneForResend;
        await clearEmailSendCooldown('verification', lockedUserEmail);
    }
    console.log('✓ OTP resend clears previous 5-attempt lockout so fresh OTP works immediately');

    // 12. Unique username validation & availability checks
    assert.equal(
        registerSchema.safeParse({
            body: { name: 'Tester', username: 'Ludo_King_01', email: 'u@example.com', password: 'Password1!' },
        }).success,
        true,
        'Valid username should be normalized and accepted on registration',
    );
    assert.equal(
        registerSchema.safeParse({
            body: { name: 'Tester', username: 'ab', email: 'u@example.com', password: 'Password1!' },
        }).success,
        false,
        'Username shorter than 3 chars must be rejected',
    );
    assert.equal(
        updateProfileSchema.safeParse({ body: { username: 'bad user!' } }).success,
        false,
        'Username with spaces or invalid symbols must be rejected',
    );
    assert.equal(
        checkUsernameSchema.safeParse({ query: { username: 'dicey_pro' } }).success,
        true,
        'Valid username query passes checkUsernameSchema',
    );
    console.log('✓ Unique username schema validation passed');

    // 13. Delete account OTP, daily limit (3/day), rollback, and schema validation
    const delUserId = '507f1f77bcf86cd799439099';
    const delEmail = 'delete-me@example.com';

    assert.equal(
        confirmDeleteAccountSchema.safeParse({ body: { otp: '123456' } }).success,
        true,
        'Valid 6-digit delete OTP passes schema',
    );
    assert.equal(
        confirmDeleteAccountSchema.safeParse({ body: { otp: '12ab56' } }).success,
        false,
        'Non-numeric delete OTP fails schema',
    );

    const deleteOtp = await createDeleteAccountToken(delUserId, 600);
    assert.match(deleteOtp, /^\d{6}$/, 'Delete account OTP must be 6 digits');
    await assert.rejects(
        () => verifyAndConsumeDeleteAccountToken(delUserId, '000000'),
        (err: unknown) => err instanceof UnauthorizedError && err.code === 'DELETE_ACCOUNT_OTP_INVALID',
    );
    await verifyAndConsumeDeleteAccountToken(delUserId, deleteOtp);
    await assert.rejects(
        () => verifyAndConsumeDeleteAccountToken(delUserId, deleteOtp),
        (err: unknown) => err instanceof UnauthorizedError,
        'Delete account OTP must be single-use',
    );

    // Daily quota: 3 allowed, 4th blocked with 429; rollback restores 1 slot
    for (let i = 1; i <= DELETE_ACCOUNT_OTP_DAILY_LIMIT; i += 1) {
        await assertDeleteAccountOtpDailyLimitNotReached(delUserId);
        const quota = await consumeDeleteAccountOtpDailyQuota(delUserId);
        assert.equal(quota.usedToday, i);
        assert.equal(quota.remainingToday, DELETE_ACCOUNT_OTP_DAILY_LIMIT - i);
    }
    await assert.rejects(
        () => assertDeleteAccountOtpDailyLimitNotReached(delUserId),
        (err: unknown) => err instanceof TooManyRequestsError && err.statusCode === 429,
        '4th daily delete OTP check must throw 429',
    );
    await assert.rejects(
        () => consumeDeleteAccountOtpDailyQuota(delUserId),
        (err: unknown) => err instanceof TooManyRequestsError && err.statusCode === 429,
        '4th daily delete OTP consume must throw 429',
    );

    // Rollback restores one slot (e.g., if email provider failed)
    await rollbackDeleteAccountOtpDailyQuota(delUserId);
    const afterRollback = await consumeDeleteAccountOtpDailyQuota(delUserId);
    assert.equal(afterRollback.usedToday, DELETE_ACCOUNT_OTP_DAILY_LIMIT);

    // Cleanup removes delete-account keys too
    await cleanupUserAuthRedisKeys(delUserId, delEmail);
    await assertDeleteAccountOtpDailyLimitNotReached(delUserId);
    console.log('✓ Delete account OTP, 3/day rate limit, rollback, and cleanup verified');

    // 14. Mobile client JSON token delivery (X-Client-Type: mobile) without leaking tokens to web
    assert.equal(isMobileClient({ headers: { 'x-client-type': 'mobile' } } as never), true);
    assert.equal(isMobileClient({ headers: { 'x-client-type': 'MOBILE' } } as never), true);
    assert.equal(isMobileClient({ headers: {} } as never), false);
    assert.equal(isMobileClient({ headers: { 'x-client-type': 'web' } } as never), false);

    const mockRes = () => {
        const headers: Record<string, string> = {};
        const cookies: Record<string, string> = {};
        let statusCode = 0;
        let body: unknown = null;
        return {
            headers,
            cookies,
            get statusCode() {
                return statusCode;
            },
            get body() {
                return body;
            },
            cookie(name: string, val: string) {
                cookies[name] = val;
                return this;
            },
            clearCookie() {
                return this;
            },
            setHeader(name: string, val: string) {
                headers[name.toLowerCase()] = val;
                return this;
            },
            status(code: number) {
                statusCode = code;
                return this;
            },
            json(payload: unknown) {
                body = payload;
                return this;
            },
        };
    };

    const origLogin = authService.login;
    const origRefresh = authService.refreshTokens;
    const origChangePwd = authService.changePassword;
    try {
        const fakeUser = { id: userId, name: 'Mobile User', email: 'm@example.com', role: 'user' };
        const fakeTokens = { accessToken: 'access-jwt-123', refreshToken: 'refresh-jwt-456' };
        authService.login = (async () => ({ user: fakeUser, tokens: fakeTokens })) as unknown as typeof authService.login;
        authService.refreshTokens = (async () => ({ tokens: fakeTokens })) as unknown as typeof authService.refreshTokens;
        authService.changePassword = (async () => ({ tokens: fakeTokens })) as unknown as typeof authService.changePassword;

        // Web login: cookies set, NO tokens in JSON body
        const webLoginRes = mockRes();
        await authController.login(
            { headers: {}, body: {}, ip: '127.0.0.1', socket: {} } as never,
            webLoginRes as never,
            (err) => { if (err) throw err; },
        );
        assert.equal(webLoginRes.statusCode, 200);
        assert.equal(webLoginRes.cookies.accessToken, fakeTokens.accessToken);
        assert.equal((webLoginRes.body as { data: Record<string, unknown> }).data.accessToken, undefined);
        assert.equal((webLoginRes.body as { data: Record<string, unknown> }).data.refreshToken, undefined);

        // Mobile login: cookies set + tokens in JSON body + Cache-Control: no-store
        const mobileLoginRes = mockRes();
        await authController.login(
            { headers: { 'x-client-type': 'mobile' }, body: {}, ip: '127.0.0.1', socket: {} } as never,
            mobileLoginRes as never,
            (err) => { if (err) throw err; },
        );
        assert.equal(mobileLoginRes.statusCode, 200);
        assert.equal(mobileLoginRes.headers['cache-control'], 'no-store');
        assert.equal((mobileLoginRes.body as { data: Record<string, unknown> }).data.accessToken, fakeTokens.accessToken);
        assert.equal((mobileLoginRes.body as { data: Record<string, unknown> }).data.refreshToken, fakeTokens.refreshToken);

        // Mobile refresh: returns rotated tokens in JSON body
        const mobileRefreshRes = mockRes();
        await authController.refreshToken(
            { headers: { 'x-client-type': 'mobile' }, cookies: {}, body: { refreshToken: 'old-rt' }, ip: '127.0.0.1', socket: {} } as never,
            mobileRefreshRes as never,
            (err) => { if (err) throw err; },
        );
        assert.equal(mobileRefreshRes.statusCode, 200);
        assert.equal(mobileRefreshRes.headers['cache-control'], 'no-store');
        assert.equal((mobileRefreshRes.body as { data: Record<string, unknown> }).data.accessToken, fakeTokens.accessToken);
        assert.equal((mobileRefreshRes.body as { data: Record<string, unknown> }).data.refreshToken, fakeTokens.refreshToken);

        // Web refresh: does NOT include tokens in JSON body
        const webRefreshRes = mockRes();
        await authController.refreshToken(
            { headers: {}, cookies: { refreshToken: 'old-rt' }, body: {}, ip: '127.0.0.1', socket: {} } as never,
            webRefreshRes as never,
            (err) => { if (err) throw err; },
        );
        assert.equal(webRefreshRes.statusCode, 200);
        assert.equal((webRefreshRes.body as { data?: unknown }).data, undefined);

        // Mobile change-password: returns rotated tokens in JSON body
        const mobileChangeRes = mockRes();
        await authController.changePassword(
            { headers: { 'x-client-type': 'mobile' }, user: { userId }, body: {}, ip: '127.0.0.1', socket: {} } as never,
            mobileChangeRes as never,
            (err) => { if (err) throw err; },
        );
        assert.equal(mobileChangeRes.statusCode, 200);
        assert.equal(mobileChangeRes.headers['cache-control'], 'no-store');
        assert.equal((mobileChangeRes.body as { data: Record<string, unknown> }).data.accessToken, fakeTokens.accessToken);
        assert.equal((mobileChangeRes.body as { data: Record<string, unknown> }).data.refreshToken, fakeTokens.refreshToken);
    } finally {
        authService.login = origLogin;
        authService.refreshTokens = origRefresh;
        authService.changePassword = origChangePwd;
    }
    console.log('✓ Mobile JSON token delivery & web cookie-only isolation passed');
};

runAuthUnitTests().catch((err) => {
    console.error('Auth unit tests failed:', err);
    process.exitCode = 1;
});
