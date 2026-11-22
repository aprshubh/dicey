import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { redisClient } from '../src/config/redis.js';
import User from '../src/auth/auth.model.js';
import authService from '../src/auth/auth.service.js';
import { getCookieOptions } from '../src/auth/auth.controller.js';
import {
    ServiceUnavailableError,
    TooManyRequestsError,
    UnauthorizedError,
} from '../src/auth/auth.errors.js';
import {
    assertOtpNotLocked,
    cleanupUserAuthRedisKeys,
    createEmailVerificationToken,
    createPasswordResetToken,
    recordOtpFailure,
    storeRefreshToken,
    validateAndRotateRefreshToken,
    verifyAndConsumeEmailToken,
} from '../src/auth/utils/redis-token.util.js';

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

        // 5. REVOKE_ALL_SESSIONS_SCRIPT
        if (script.includes('return #ids')) {
            const ids = this.smembers(KEYS[0]);
            for (const id of ids) {
                this.del(`${ARGV[0]}${ARGV[1]}:${id}`);
            }
            this.del(KEYS[0]);
            return ids.length;
        }

        // 6. REVOKE_REFRESH_SESSION_SCRIPT
        if (script.includes("redis.call('SREM', KEYS[2], ARGV[1])")) {
            this.del(KEYS[0]);
            this.srem(KEYS[1], ARGV[0]);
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
    redisClient.set = (async (key: string, value: string, opts?: { EX?: number }) => {
        mockRedis.set(key, value, opts?.EX);
        return 'OK';
    }) as unknown as typeof redisClient.set;
    redisClient.del = (async (keys: string | string[]) => mockRedis.del(keys)) as unknown as typeof redisClient.del;
    redisClient.ttl = (async (key: string) => mockRedis.ttl(key)) as unknown as typeof redisClient.ttl;
    redisClient.keys = (async (pattern: string) => mockRedis.keys(pattern)) as unknown as typeof redisClient.keys;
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
    const rotatedB = await validateAndRotateRefreshToken(userId, 'jti-1', 'jti-2-ignored', {}, 10);
    assert.equal(rotatedB, 'jti-2', 'Concurrent refresh within grace window must return the newly rotated tokenId');
    assert.equal(mockRedis.exists(`auth:refresh:${userId}:other-device-jti`), 1, 'Other device session must remain intact');

    // Now jti-2 rotates to jti-3
    const rotatedC = await validateAndRotateRefreshToken(userId, 'jti-2', 'jti-3', {}, 10);
    assert.equal(rotatedC, 'jti-3');

    // Reusing jti-1 after jti-2 has already rotated to jti-3 MUST trigger TOKEN_REUSE_DETECTED and purge all user sessions
    await assert.rejects(
        () => validateAndRotateRefreshToken(userId, 'jti-1', 'jti-attacker', {}, 10),
        (err: unknown) => err instanceof UnauthorizedError && err.code === 'TOKEN_REUSE_DETECTED'
    );
    assert.equal(mockRedis.exists(`auth:refresh:${userId}:jti-3`), 0, 'Active session must be revoked on token reuse');
    assert.equal(mockRedis.exists(`auth:refresh:${userId}:other-device-jti`), 0, 'All user device sessions must be revoked on token reuse');
    console.log('✓ Refresh-token concurrency grace window & reuse theft detection passed');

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
    }
    console.log('✓ Account enumeration prevention on forgotPassword & resendVerification passed');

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
};

runAuthUnitTests().catch((err) => {
    console.error('Auth unit tests failed:', err);
    process.exitCode = 1;
});
