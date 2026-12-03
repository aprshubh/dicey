import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import { createServer } from 'node:http';
import { connect as connectNetSocket, type Socket } from 'node:net';
import app from '../src/app.js';
import connectDB from '../src/config/db.js';
import connectRedis, { redisClient } from '../src/config/redis.js';
import config from '../src/config/config.js';
import User from '../src/modules/auth/auth.model.js';
import { getCookieOptions } from '../src/modules/auth/auth.controller.js';
import {
    cleanupUserAuthRedisKeys,
    clearEmailSendCooldown,
    createEmailVerificationToken,
    validateAndRotateRefreshToken,
} from '../src/modules/auth/utils/redis-token.util.js';
import { verifyRefreshToken } from '../src/modules/auth/utils/token.util.js';
import { attachRealtimeServer } from '../src/modules/realtime/websocket.server.js';

const TEST_EMAIL = `test_${Date.now()}@example.com`;
const TEST_PASSWORD = 'TestPassword123!';
const TEST_NEW_PASSWORD = 'NewTestPassword456!';

const extractCookies = (res: Response): { accessToken: string; refreshToken: string; header: string } => {
    const raw = res.headers.getSetCookie?.() ?? (res.headers.get('set-cookie') ? [res.headers.get('set-cookie')!] : []);
    const joined = raw.join('; ');
    const accessMatch = joined.match(/accessToken=([^;]+)/);
    const refreshMatch = joined.match(/refreshToken=([^;]+)/);
    const accessToken = accessMatch?.[1] ?? '';
    const refreshToken = refreshMatch?.[1] ?? '';
    return {
        accessToken,
        refreshToken,
        header: `accessToken=${accessToken}; refreshToken=${refreshToken}`,
    };
};

const openRawWebSocket = async (port: number, ticket: string): Promise<{ socket: Socket; waitForClose: Promise<boolean> }> => {
    const socket = connectNetSocket(port, '127.0.0.1');
    const secKey = randomBytes(16).toString('base64');

    await new Promise<void>((resolve, reject) => {
        const onData = (chunk: Buffer) => {
            const text = chunk.toString('utf8');
            if (text.startsWith('HTTP/1.1 101')) {
                socket.off('data', onData);
                resolve();
            } else {
                socket.off('data', onData);
                reject(new Error(`Unexpected WS upgrade response: ${text}`));
            }
        };
        socket.on('error', reject);
        socket.on('data', onData);
        socket.write(
            [
                `GET /realtime?ticket=${encodeURIComponent(ticket)} HTTP/1.1`,
                `Host: 127.0.0.1:${port}`,
                'Upgrade: websocket',
                'Connection: Upgrade',
                `Sec-WebSocket-Key: ${secKey}`,
                'Sec-WebSocket-Version: 13',
                '',
                '',
            ].join('\r\n'),
        );
    });

    const waitForClose = new Promise<boolean>((resolve) => {
        const timer = setTimeout(() => resolve(false), 2000);
        const done = () => {
            clearTimeout(timer);
            resolve(true);
        };
        socket.once('close', done);
        socket.once('end', done);
        socket.on('data', (chunk: Buffer) => {
            if (chunk.length >= 2 && (chunk[0] & 0x0f) === 0x8) {
                done();
            }
        });
    });

    return { socket, waitForClose };
};

const runTests = async () => {
    if (config.isProduction) {
        throw new Error('Refusing to run e2e tests in production mode.');
    }
    console.log('--- STARTING PRODUCTION AUTH TEST SUITE ---');

    await connectDB(config.mongoUri);
    await connectRedis();

    const clearRateLimits = async (): Promise<void> => {
        const keys = await redisClient.keys('ratelimit:*');
        if (keys.length > 0) await redisClient.del(keys);
    };
    await clearRateLimits();

    const createdTestEmails = new Set<string>([TEST_EMAIL.toLowerCase()]);

    const server = createServer(app);
    await attachRealtimeServer(server);
    await new Promise<void>((resolve) => {
        server.listen(0, '127.0.0.1', () => resolve());
    });

    const address = server.address();
    if (!address || typeof address === 'string') {
        throw new Error('Server address failed');
    }
    const baseUrl = `http://127.0.0.1:${address.port}`;
    console.log(`Test server running at ${baseUrl}`);

    try {
        // 1. Health check
        console.log('\n[1] Testing /health...');
        const healthRes = await fetch(`${baseUrl}/health`);
        assert.equal(healthRes.status, 200);
        const healthData = await healthRes.json();
        assert.equal(healthData.status, 'ok');
        console.log('✓ Health check passed');

        // 1b. Reject cross-site state-changing requests
        const foreignOriginRes = await fetch(`${baseUrl}/api/v1/auth/logout`, {
            method: 'POST',
            headers: { Origin: 'https://attacker.example' },
        });
        assert.equal(foreignOriginRes.status, 403);
        const foreignOriginData = await foreignOriginRes.json();
        assert.equal(foreignOriginData.code, 'ORIGIN_NOT_ALLOWED');
        console.log('✓ Cross-site state-changing request rejected');

        // 2. Weak password registration test
        console.log('\n[2] Testing registration with weak password...');
        const weakRegRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                name: 'Weak Pass',
                email: 'weak@example.com',
                password: 'weak',
            }),
        });
        assert.equal(weakRegRes.status, 400);
        const weakRegData = await weakRegRes.json();
        assert.equal(weakRegData.success, false);
        assert.equal(weakRegData.code, 'BAD_REQUEST');
        console.log('✓ Weak password properly rejected');

        // 3. Successful registration (no cookies until verified + 6-digit OTP)
        console.log('\n[3] Testing successful registration & 6-digit OTP verification...');
        const regRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                name: 'Test User',
                email: TEST_EMAIL,
                password: TEST_PASSWORD,
            }),
        });
        assert.equal(regRes.status, 201);
        const regData = await regRes.json();
        assert.equal(regData.success, true);
        assert.equal(regData.data.user.email, TEST_EMAIL.toLowerCase());
        assert.equal(regData.data.user.name, 'Test User');
        assert.equal(regData.data.user.role, 'user');
        assert.equal(regData.data.tokens, undefined);
        assert.equal(regData.data.user.password, undefined);
        assert.equal(regRes.headers.get('set-cookie'), null, 'Cookies must NOT be set on unverified register');

        const unverifiedLoginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: TEST_EMAIL, password: TEST_PASSWORD }),
        });
        assert.equal(unverifiedLoginRes.status, 401);
        assert.equal((await unverifiedLoginRes.json()).code, 'EMAIL_NOT_VERIFIED');

        const verificationToken = regData.data.verificationToken;
        assert.match(String(verificationToken), /^\d{6}$/, 'A 6-digit development verification OTP must be returned');
        const verifyRes = await fetch(`${baseUrl}/api/v1/auth/verify-email`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ token: verificationToken, email: TEST_EMAIL }),
        });
        assert.equal(verifyRes.status, 200);
        const reusedVerificationRes = await fetch(`${baseUrl}/api/v1/auth/verify-email`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ token: verificationToken, email: TEST_EMAIL }),
        });
        assert.equal(reusedVerificationRes.status, 401);
        assert.equal((await reusedVerificationRes.json()).code, 'EMAIL_VERIFICATION_TOKEN_INVALID');
        console.log('✓ Registration & single-use 6-digit OTP verification succeeded');

        // 4. Duplicate registration test
        console.log('\n[4] Testing duplicate email registration...');
        const dupRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                name: 'Duplicate User',
                email: TEST_EMAIL,
                password: TEST_PASSWORD,
            }),
        });
        assert.equal(dupRes.status, 409);
        assert.equal((await dupRes.json()).code, 'CONFLICT');
        console.log('✓ Duplicate email conflict properly rejected');

        // 5. Login with invalid password
        console.log('\n[5] Testing login with invalid password...');
        const badLoginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                email: TEST_EMAIL,
                password: 'WrongPassword123!',
            }),
        });
        assert.equal(badLoginRes.status, 401);
        assert.equal((await badLoginRes.json()).code, 'INVALID_CREDENTIALS');
        console.log('✓ Invalid login rejected');

        // 6. Successful login (HttpOnly cookies)
        console.log('\n[6] Testing successful login...');
        const loginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                email: TEST_EMAIL,
                password: TEST_PASSWORD,
            }),
        });
        assert.equal(loginRes.status, 200);
        const loginData = await loginRes.json();
        assert.equal(loginData.success, true);
        let session = extractCookies(loginRes);
        assert.ok(session.accessToken, 'accessToken cookie must be set on login');
        assert.ok(session.refreshToken, 'refreshToken cookie must be set on login');
        console.log('✓ Login successful with HttpOnly cookies');

        // 7. Protected route /me with cookie
        console.log('\n[7] Testing GET /me...');
        const meRes = await fetch(`${baseUrl}/api/v1/auth/me`, {
            headers: { Cookie: session.header },
        });
        assert.equal(meRes.status, 200);
        const meData = await meRes.json();
        assert.equal(meData.data.user.email, TEST_EMAIL.toLowerCase());
        console.log('✓ Authenticated request succeeded');

        // 7b. H1 regression check: GET /api/v1/matches/history with query validation (Express 5)
        const historyRes = await fetch(`${baseUrl}/api/v1/matches/history?page=1&limit=10`, {
            headers: { Cookie: session.header },
        });
        assert.equal(historyRes.status, 200, 'GET /matches/history must not throw Express 5 req.query getter error');
        const historyData = await historyRes.json();
        assert.equal(historyData.success, true);
        assert.ok(Array.isArray(historyData.data.items));
        console.log('✓ GET /matches/history query validation succeeded');

        // 8. Protected route /me without token
        console.log('\n[8] Testing GET /me without token...');
        const unauthRes = await fetch(`${baseUrl}/api/v1/auth/me`);
        assert.equal(unauthRes.status, 401);
        assert.equal((await unauthRes.json()).code, 'TOKEN_MISSING');
        console.log('✓ Unauthenticated request rejected');

        // 9. Update profile
        console.log('\n[9] Testing PATCH /me...');
        const updateRes = await fetch(`${baseUrl}/api/v1/auth/me`, {
            method: 'PATCH',
            headers: {
                'Content-Type': 'application/json',
                Cookie: session.header,
            },
            body: JSON.stringify({ name: 'Updated Name' }),
        });
        assert.equal(updateRes.status, 200);
        assert.equal((await updateRes.json()).data.user.name, 'Updated Name');
        console.log('✓ Profile update succeeded');

        // 10. Token Refresh, Concurrency Grace Period, and Rotation
        console.log('\n[10] Testing POST /refresh-token (Concurrent Requests & Rotation)...');
        const oldRefreshToken = session.refreshToken;
        const [concResA, concResB] = await Promise.all([
            fetch(`${baseUrl}/api/v1/auth/refresh-token`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Cookie: session.header,
                },
            }),
            fetch(`${baseUrl}/api/v1/auth/refresh-token`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Cookie: session.header,
                },
            }),
        ]);
        assert.equal(concResA.status, 200, 'First concurrent refresh request must succeed');
        assert.equal(concResB.status, 200, 'Second concurrent refresh request within grace window must also succeed');
        const sessionA = extractCookies(concResA);
        const sessionB = extractCookies(concResB);
        assert.ok(sessionA.accessToken && sessionA.refreshToken);
        assert.ok(sessionB.accessToken && sessionB.refreshToken);
        assert.notEqual(sessionA.refreshToken, oldRefreshToken, 'Refresh token must be rotated');
        assert.equal(
            verifyRefreshToken(sessionA.refreshToken).jti,
            verifyRefreshToken(sessionB.refreshToken).jti,
            'Concurrent refresh requests must converge on the same rotated session jti'
        );

        // Rotate one more time so oldRefreshToken's grace target is no longer active
        const nextRefreshRes = await fetch(`${baseUrl}/api/v1/auth/refresh-token`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Cookie: sessionA.header,
            },
        });
        assert.equal(nextRefreshRes.status, 200);
        session = extractCookies(nextRefreshRes);
        console.log('✓ Concurrent refresh grace handling & rotation succeeded');

        // 11. Security Theft Detection: Reusing old rotated refresh token outside grace / after next rotation
        console.log('\n[11] Testing Security: Refresh Token Reuse Detection...');
        const reuseRes = await fetch(`${baseUrl}/api/v1/auth/refresh-token`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ refreshToken: oldRefreshToken }),
        });
        assert.equal(reuseRes.status, 401);
        assert.equal((await reuseRes.json()).code, 'TOKEN_REUSE_DETECTED');

        const invalidatedRes = await fetch(`${baseUrl}/api/v1/auth/refresh-token`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ refreshToken: session.refreshToken }),
        });
        assert.equal(invalidatedRes.status, 401);
        console.log('✓ Stolen / reused token detected & all sessions purged');

        // 12. Single-device enforcement: second login immediately revokes prior device session
        console.log('\n[12] Testing single-device login revocation...');
        await clearRateLimits();
        const reloginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                email: TEST_EMAIL,
                password: TEST_PASSWORD,
            }),
        });
        assert.equal(reloginRes.status, 200);
        const firstDeviceSession = extractCookies(reloginRes);

        const secondDeviceLoginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                email: TEST_EMAIL,
                password: TEST_PASSWORD,
            }),
        });
        assert.equal(secondDeviceLoginRes.status, 200);
        session = extractCookies(secondDeviceLoginRes);

        // Device 1's access token and refresh token must be revoked immediately when Device 2 logs in
        const device1MeAfterSecondLogin = await fetch(`${baseUrl}/api/v1/auth/me`, {
            headers: { Cookie: firstDeviceSession.header },
        });
        assert.equal(device1MeAfterSecondLogin.status, 401);
        assert.equal((await device1MeAfterSecondLogin.json()).code, 'SESSION_REVOKED');

        const device1RefreshAfterSecondLogin = await fetch(`${baseUrl}/api/v1/auth/refresh-token`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Cookie: firstDeviceSession.header,
            },
        });
        assert.equal(device1RefreshAfterSecondLogin.status, 401);
        console.log('✓ Second device login immediately revoked prior device session');

        // 13. Change Password rotates current session and revokes prior tokens
        console.log('\n[13] Testing POST /change-password revokes prior session tokens...');
        const preChangeSession = session;
        const changePassRes = await fetch(`${baseUrl}/api/v1/auth/change-password`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Cookie: session.header,
            },
            body: JSON.stringify({
                currentPassword: TEST_PASSWORD,
                newPassword: TEST_NEW_PASSWORD,
            }),
        });
        assert.equal(changePassRes.status, 200);
        session = extractCookies(changePassRes);
        assert.ok(session.accessToken);

        // Active device remains authenticated with its newly issued cookies
        const activeDeviceMeAfterPwChange = await fetch(`${baseUrl}/api/v1/auth/me`, {
            headers: { Cookie: session.header },
        });
        assert.equal(activeDeviceMeAfterPwChange.status, 200);

        // Previous access token and refresh token must both be rejected immediately
        const priorMeAfterPwChange = await fetch(`${baseUrl}/api/v1/auth/me`, {
            headers: { Cookie: preChangeSession.header },
        });
        assert.equal(priorMeAfterPwChange.status, 401);
        assert.equal((await priorMeAfterPwChange.json()).code, 'SESSION_REVOKED');

        const priorRefreshAfterPwChange = await fetch(`${baseUrl}/api/v1/auth/refresh-token`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Cookie: preChangeSession.header,
            },
        });
        assert.equal(priorRefreshAfterPwChange.status, 401);
        console.log('✓ Password changed & prior session tokens revoked');

        // 14. Forgot Password & Reset Password (6-digit OTP)
        console.log('\n[14] Testing Forgot & Reset Password Flow...');
        const forgotRes = await fetch(`${baseUrl}/api/v1/auth/forgot-password`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: TEST_EMAIL }),
        });
        assert.equal(forgotRes.status, 200);
        const forgotData = await forgotRes.json();
        const resetToken = forgotData.data?.resetToken;
        assert.match(String(resetToken), /^\d{6}$/, '6-digit reset OTP should be generated');

        const RESET_FINAL_PASSWORD = 'FinalPassword999!';
        const resetRes = await fetch(`${baseUrl}/api/v1/auth/reset-password`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                token: resetToken,
                email: TEST_EMAIL,
                newPassword: RESET_FINAL_PASSWORD,
            }),
        });
        assert.equal(resetRes.status, 200);
        console.log('✓ Password successfully reset via 6-digit OTP');

        // 15. Verify login with reset password
        console.log('\n[15] Verifying login with newly reset password...');
        await clearRateLimits();
        const finalLoginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                email: TEST_EMAIL,
                password: RESET_FINAL_PASSWORD,
            }),
        });
        assert.equal(finalLoginRes.status, 200);
        session = extractCookies(finalLoginRes);
        console.log('✓ Login with newly reset password confirmed');

        // 16. Logout & Access Token Blacklisting
        console.log('\n[16] Testing Logout & Instant Token Blacklist...');
        const logoutRes = await fetch(`${baseUrl}/api/v1/auth/logout`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Cookie: session.header,
            },
        });
        assert.equal(logoutRes.status, 200);

        const afterLogoutMeRes = await fetch(`${baseUrl}/api/v1/auth/me`, {
            headers: { Cookie: session.header },
        });
        assert.equal(afterLogoutMeRes.status, 401);
        assert.equal((await afterLogoutMeRes.json()).code, 'TOKEN_REVOKED');
        console.log('✓ Logout and access token blacklisting verified');

        // 17. Logout-All immediately invalidates existing access tokens via authVersion
        console.log('\n[17] Testing Logout-All immediate access token invalidation...');
        const rlKeys = await redisClient.keys('ratelimit:*');
        if (rlKeys.length > 0) await redisClient.del(rlKeys);
        const deviceARes = await fetch(`${baseUrl}/api/v1/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: TEST_EMAIL, password: RESET_FINAL_PASSWORD }),
        });
        assert.equal(deviceARes.status, 200);
        const deviceA = extractCookies(deviceARes);

        const deviceBRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: TEST_EMAIL, password: RESET_FINAL_PASSWORD }),
        });
        assert.equal(deviceBRes.status, 200);
        const deviceB = extractCookies(deviceBRes);

        // Single-device login already revoked deviceA
        const deviceAMeAfterBLogin = await fetch(`${baseUrl}/api/v1/auth/me`, {
            headers: { Cookie: deviceA.header },
        });
        assert.equal(deviceAMeAfterBLogin.status, 401);
        assert.equal((await deviceAMeAfterBLogin.json()).code, 'SESSION_REVOKED');

        const logoutAllRes = await fetch(`${baseUrl}/api/v1/auth/logout-all`, {
            method: 'POST',
            headers: { Cookie: deviceB.header },
        });
        assert.equal(logoutAllRes.status, 200);

        const deviceBMeAfter = await fetch(`${baseUrl}/api/v1/auth/me`, {
            headers: { Cookie: deviceB.header },
        });
        assert.equal(deviceBMeAfter.status, 401);
        assert.equal((await deviceBMeAfter.json()).code, 'SESSION_REVOKED');
        console.log('✓ Logout-All immediately revoked active access tokens via authVersion');

        // 18. Account-level OTP attempt lockout (5 wrong attempts invalidates OTP & blocks)
        console.log('\n[18] Testing account-level OTP brute-force lockout...');
        await clearRateLimits();
        const otpUserEmail = `test_otp_${Date.now()}@example.com`;
        createdTestEmails.add(otpUserEmail.toLowerCase());
        const otpRegRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: 'OTP User', email: otpUserEmail, password: TEST_PASSWORD }),
        });
        assert.equal(otpRegRes.status, 201);
        const otpRegData = await otpRegRes.json();
        const validOtp = String(otpRegData.data.verificationToken);

        for (let i = 1; i <= 4; i += 1) {
            const badOtp = await fetch(`${baseUrl}/api/v1/auth/verify-email`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ token: '000000', email: otpUserEmail }),
            });
            assert.equal(badOtp.status, 401);
        }
        const fifthBadOtp = await fetch(`${baseUrl}/api/v1/auth/verify-email`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ token: '000000', email: otpUserEmail }),
        });
        assert.equal(fifthBadOtp.status, 429, 'Fifth failed OTP attempt must trigger account lockout');

        const validAfterLock = await fetch(`${baseUrl}/api/v1/auth/verify-email`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ token: validOtp, email: otpUserEmail }),
        });
        assert.equal(validAfterLock.status, 429, 'Locked account cannot verify even with previous OTP');

        // Resending verification OTP clears the 5-attempt lockout so the newly issued code works immediately
        const resendAfterLockRes = await fetch(`${baseUrl}/api/v1/auth/resend-verification`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: otpUserEmail }),
        });
        assert.equal(resendAfterLockRes.status, 200);
        const freshOtpAfterLock = String((await resendAfterLockRes.json()).data?.verificationToken);
        assert.match(freshOtpAfterLock, /^\d{6}$/);
        const verifyFreshAfterLock = await fetch(`${baseUrl}/api/v1/auth/verify-email`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ token: freshOtpAfterLock, email: otpUserEmail }),
        });
        assert.equal(verifyFreshAfterLock.status, 200, 'Newly issued OTP after resend must clear lockout and succeed');
        console.log('✓ Account-level 5-attempt OTP lockout & resend lockout-reset verified');

        // 19. Forgot-password & Resend-verification Account Enumeration Prevention
        console.log('\n[19] Testing account enumeration protection on forgot-password & resend-verification...');
        const rlKeys2 = await redisClient.keys('ratelimit:*');
        if (rlKeys2.length > 0) await redisClient.del(rlKeys2);

        const unknownEmail = `nonexistent_${Date.now()}@example.com`;
        const forgotUnknownRes = await fetch(`${baseUrl}/api/v1/auth/forgot-password`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: unknownEmail }),
        });
        const forgotKnownRes = await fetch(`${baseUrl}/api/v1/auth/forgot-password`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: TEST_EMAIL }),
        });
        assert.equal(forgotUnknownRes.status, 200, 'Nonexistent email must return HTTP 200 on forgot-password');
        assert.equal(forgotKnownRes.status, 200);
        const forgotUnknownBody = await forgotUnknownRes.json();
        const forgotKnownBody = await forgotKnownRes.json();
        assert.equal(forgotUnknownBody.message, forgotKnownBody.message, 'Forgot-password message must be identical');

        const resendUnknownRes = await fetch(`${baseUrl}/api/v1/auth/resend-verification`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: unknownEmail }),
        });
        const resendVerifiedRes = await fetch(`${baseUrl}/api/v1/auth/resend-verification`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: TEST_EMAIL }),
        });
        assert.equal(resendUnknownRes.status, 200, 'Nonexistent email must return HTTP 200 on resend-verification');
        assert.equal(resendVerifiedRes.status, 200, 'Already verified email must return HTTP 200 on resend-verification');
        const resendUnknownBody = await resendUnknownRes.json();
        const resendVerifiedBody = await resendVerifiedRes.json();
        assert.equal(resendUnknownBody.message, resendVerifiedBody.message, 'Resend-verification message must be identical');
        console.log('✓ Account enumeration prevented on forgot-password and resend-verification');

        // 20. OTP Expiry and Resend Invalidation
        console.log('\n[20] Testing OTP expiry and resend invalidation...');
        const rlKeys3 = await redisClient.keys('ratelimit:*');
        if (rlKeys3.length > 0) await redisClient.del(rlKeys3);

        const resendUserEmail = `test_resend_${Date.now()}@example.com`;
        createdTestEmails.add(resendUserEmail.toLowerCase());
        const resendRegRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: 'Resend User', email: resendUserEmail, password: TEST_PASSWORD }),
        });
        assert.equal(resendRegRes.status, 201);
        const firstOtp = String((await resendRegRes.json()).data.verificationToken);

        const resendCallRes = await fetch(`${baseUrl}/api/v1/auth/resend-verification`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: resendUserEmail }),
        });
        assert.equal(resendCallRes.status, 200);
        const secondOtp = String((await resendCallRes.json()).data.verificationToken);
        assert.match(secondOtp, /^\d{6}$/);

        // If the random 6-digit OTP differs, the first OTP must now be rejected
        if (firstOtp !== secondOtp) {
            const oldOtpAttempt = await fetch(`${baseUrl}/api/v1/auth/verify-email`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ token: firstOtp, email: resendUserEmail }),
            });
            assert.equal(oldOtpAttempt.status, 401, 'Previous OTP must be invalidated when a new OTP is issued');
        }

        // Test expired OTP (1-second TTL)
        const resendUserDoc = await User.findOne({ email: resendUserEmail.toLowerCase() });
        assert.ok(resendUserDoc);
        const shortLivedOtp = await createEmailVerificationToken(resendUserDoc.id, 1);
        await new Promise((r) => setTimeout(r, 1250));
        const expiredOtpAttempt = await fetch(`${baseUrl}/api/v1/auth/verify-email`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ token: shortLivedOtp, email: resendUserEmail }),
        });
        assert.equal(expiredOtpAttempt.status, 401, 'Expired OTP must be rejected');
        console.log('✓ OTP resend invalidation and TTL expiry verified');

        // 21. Session restoration after browser restart (accessToken expired/missing, refreshToken cookie persists)
        console.log('\n[21] Testing session restoration after browser restart...');
        const rlKeys4 = await redisClient.keys('ratelimit:*');
        if (rlKeys4.length > 0) await redisClient.del(rlKeys4);

        const restartLoginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: TEST_EMAIL, password: RESET_FINAL_PASSWORD }),
        });
        assert.equal(restartLoginRes.status, 200);
        const restartCookies = extractCookies(restartLoginRes);

        // Simulate browser restart where short-lived accessToken expired, leaving only refreshToken cookie
        const meWithoutAccessRes = await fetch(`${baseUrl}/api/v1/auth/me`, {
            headers: { Cookie: `refreshToken=${restartCookies.refreshToken}` },
        });
        assert.equal(meWithoutAccessRes.status, 401);

        const restoreRefreshRes = await fetch(`${baseUrl}/api/v1/auth/refresh-token`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Cookie: `refreshToken=${restartCookies.refreshToken}`,
            },
        });
        assert.equal(restoreRefreshRes.status, 200);
        const restoredSession = extractCookies(restoreRefreshRes);
        const meAfterRestoreRes = await fetch(`${baseUrl}/api/v1/auth/me`, {
            headers: { Cookie: restoredSession.header },
        });
        assert.equal(meAfterRestoreRes.status, 200);
        assert.equal((await meAfterRestoreRes.json()).data.user.email, TEST_EMAIL.toLowerCase());
        console.log('✓ Session restoration after browser restart verified');

        // 22. Cookie attributes in production mode & Redis unavailability handling
        console.log('\n[22] Testing production cookie attributes & Redis unavailability...');
        const prodCookieOpts = getCookieOptions(15 * 60 * 1000, true);
        assert.equal(prodCookieOpts.httpOnly, true);
        assert.equal(prodCookieOpts.secure, true);
        assert.equal(prodCookieOpts.sameSite, 'lax');
        assert.equal(prodCookieOpts.path, '/');
        assert.equal(prodCookieOpts.maxAge, 15 * 60 * 1000);

        const devCookieHeader = restartLoginRes.headers.getSetCookie?.().join('; ') ?? '';
        assert.match(devCookieHeader, /HttpOnly/i);
        assert.match(devCookieHeader, /SameSite=Lax/i);
        assert.match(devCookieHeader, /Path=\//i);

        // Simulate Redis unavailable during authentication check
        const origIsReady = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(redisClient), 'isReady')
            ?? Object.getOwnPropertyDescriptor(redisClient, 'isReady');
        Object.defineProperty(redisClient, 'isReady', { value: false, configurable: true });
        try {
            await assert.rejects(
                () => validateAndRotateRefreshToken('dummyUser', 'oldJti', 'newJti'),
                (err: unknown) => (err as { statusCode?: number }).statusCode === 503
            );
            const meWhenRedisDown = await fetch(`${baseUrl}/api/v1/auth/me`, {
                headers: { Cookie: restoredSession.header },
            });
            assert.equal(meWhenRedisDown.status, 503, 'Protected route must return 503 when Redis is unavailable');
        } finally {
            if (origIsReady) {
                Object.defineProperty(redisClient, 'isReady', origIsReady);
            } else {
                delete (redisClient as unknown as Record<string, unknown>).isReady;
            }
        }
        console.log('✓ Production cookie attributes & Redis 503 handling verified');

        // 23. AUTH-01: Logout & Logout-All immediately close active WebSocket connections
        console.log('\n[23] Testing AUTH-01: WebSocket termination on logout, logout-all, authVersion drift & malformed frames...');
        await clearRateLimits();
        const wsTicketRes1 = await fetch(`${baseUrl}/api/v1/realtime/ticket`, {
            method: 'POST',
            headers: { Cookie: restoredSession.header },
        });
        assert.equal(wsTicketRes1.status, 201);
        const wsTicket1 = String((await wsTicketRes1.json()).data.ticket);
        const wsConn1 = await openRawWebSocket(address.port, wsTicket1);

        // Single-use ticket: reusing the consumed ticket must fail with 401
        await assert.rejects(
            () => openRawWebSocket(address.port, wsTicket1),
            /401/,
            'Reusing a consumed WebSocket ticket must be rejected with 401',
        );

        const wsLogoutRes = await fetch(`${baseUrl}/api/v1/auth/logout`, {
            method: 'POST',
            headers: { Cookie: restoredSession.header },
        });
        assert.equal(wsLogoutRes.status, 200);
        const closedOnLogout = await wsConn1.waitForClose;
        assert.equal(closedOnLogout, true, 'Active WebSocket must be terminated immediately upon logout');
        wsConn1.socket.destroy();

        // Re-login and verify WebSocket closes on logout-all
        const wsReloginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: TEST_EMAIL, password: RESET_FINAL_PASSWORD }),
        });
        assert.equal(wsReloginRes.status, 200);
        const wsSession2 = extractCookies(wsReloginRes);
        const wsTicketRes2 = await fetch(`${baseUrl}/api/v1/realtime/ticket`, {
            method: 'POST',
            headers: { Cookie: wsSession2.header },
        });
        assert.equal(wsTicketRes2.status, 201);
        const wsTicket2 = String((await wsTicketRes2.json()).data.ticket);
        const wsConn2 = await openRawWebSocket(address.port, wsTicket2);

        const wsLogoutAllRes = await fetch(`${baseUrl}/api/v1/auth/logout-all`, {
            method: 'POST',
            headers: { Cookie: wsSession2.header },
        });
        assert.equal(wsLogoutAllRes.status, 200);
        const closedOnLogoutAll = await wsConn2.waitForClose;
        assert.equal(closedOnLogoutAll, true, 'Active WebSocket must be terminated immediately upon logout-all');
        wsConn2.socket.destroy();

        // Test unmasked / malformed frame rejection & authVersion revalidation on message
        const wsReloginRes3 = await fetch(`${baseUrl}/api/v1/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: TEST_EMAIL, password: RESET_FINAL_PASSWORD }),
        });
        assert.equal(wsReloginRes3.status, 200);
        const wsSession3 = extractCookies(wsReloginRes3);
        const wsTicketRes3 = await fetch(`${baseUrl}/api/v1/realtime/ticket`, {
            method: 'POST',
            headers: { Cookie: wsSession3.header },
        });
        const wsTicket3 = String((await wsTicketRes3.json()).data.ticket);
        const wsConn3 = await openRawWebSocket(address.port, wsTicket3);
        // Send an unmasked client text frame (RFC 6455 violation -> server must close with 1002)
        wsConn3.socket.write(Buffer.from([0x81, 0x02, 0x7b, 0x7d]));
        assert.equal(await wsConn3.waitForClose, true, 'Unmasked WebSocket frame must close the connection');
        wsConn3.socket.destroy();
        console.log('✓ Active WebSocket connections terminated on logout, logout-all, ticket reuse & malformed frame');

        // 24. AUTH-02: Refresh token validates authVersion against database even if Redis session exists
        console.log('\n[24] Testing AUTH-02: Refresh token rejects stale authVersion...');
        await clearRateLimits();
        const avLoginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: TEST_EMAIL, password: RESET_FINAL_PASSWORD }),
        });
        assert.equal(avLoginRes.status, 200);
        const avSession = extractCookies(avLoginRes);

        // Simulate DB authVersion bump without Redis session wipe
        await User.updateOne({ email: TEST_EMAIL.toLowerCase() }, { $inc: { authVersion: 1 } });

        const staleAvRefreshRes = await fetch(`${baseUrl}/api/v1/auth/refresh-token`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Cookie: avSession.header,
            },
        });
        assert.equal(staleAvRefreshRes.status, 401);
        assert.equal((await staleAvRefreshRes.json()).code, 'SESSION_REVOKED');
        console.log('✓ Refresh token with stale authVersion rejected before rotation');

        // 25. AUTH-04: Concurrent refresh + logout race revokes rotated successor session
        console.log('\n[25] Testing AUTH-04: Concurrent refresh + logout race...');
        await clearRateLimits();
        const raceLoginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: TEST_EMAIL, password: RESET_FINAL_PASSWORD }),
        });
        assert.equal(raceLoginRes.status, 200);
        const initialRaceSession = extractCookies(raceLoginRes);

        // Tab A refreshes initialRaceSession -> gets rotatedRaceSession
        const tabARefreshRes = await fetch(`${baseUrl}/api/v1/auth/refresh-token`, {
            method: 'POST',
            headers: { Cookie: initialRaceSession.header },
        });
        assert.equal(tabARefreshRes.status, 200);
        const rotatedRaceSession = extractCookies(tabARefreshRes);

        // Tab B concurrently logs out presenting the old initialRaceSession cookie within the grace window
        const tabBLogoutRes = await fetch(`${baseUrl}/api/v1/auth/logout`, {
            method: 'POST',
            headers: { Cookie: initialRaceSession.header },
        });
        assert.equal(tabBLogoutRes.status, 200);

        // Tab A's newly rotated refresh token must also be revoked
        const tabASubsequentRefreshRes = await fetch(`${baseUrl}/api/v1/auth/refresh-token`, {
            method: 'POST',
            headers: { Cookie: rotatedRaceSession.header },
        });
        assert.equal(tabASubsequentRefreshRes.status, 401, 'Rotated successor refresh token must not survive logout');
        console.log('✓ Concurrent refresh + logout race revoked successor session');

        // 26. AUTH-05: Logout clears auth cookies even when Redis revocation encounters an error
        console.log('\n[26] Testing AUTH-05: Logout clears cookies even when Redis fails...');
        const origIsReady2 = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(redisClient), 'isReady')
            ?? Object.getOwnPropertyDescriptor(redisClient, 'isReady');
        Object.defineProperty(redisClient, 'isReady', { value: false, configurable: true });
        try {
            const failedLogoutRes = await fetch(`${baseUrl}/api/v1/auth/logout`, {
                method: 'POST',
                headers: { Cookie: initialRaceSession.header },
            });
            assert.equal(failedLogoutRes.status, 503);
            const clearCookieHeader = failedLogoutRes.headers.getSetCookie?.().join('; ') ?? '';
            assert.match(clearCookieHeader, /accessToken=;/i, 'accessToken cookie must be cleared even on 503 logout error');
            assert.match(clearCookieHeader, /refreshToken=;/i, 'refreshToken cookie must be cleared even on 503 logout error');
        } finally {
            if (origIsReady2) {
                Object.defineProperty(redisClient, 'isReady', origIsReady2);
            } else {
                delete (redisClient as unknown as Record<string, unknown>).isReady;
            }
        }
        console.log('✓ Logout always clears auth cookies even on backend failure');

        // 27. AUTH-06 & AUTH-07: 72-byte password boundary & per-account email cooldown
        console.log('\n[27] Testing AUTH-06 (72-byte password limit) & AUTH-07 (per-account resend cooldown)...');
        await clearRateLimits();
        const over72Password = `Aa1!${'z'.repeat(70)}`;
        const over72RegRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                name: 'Too Long',
                email: `longpw_${Date.now()}@example.com`,
                password: over72Password,
            }),
        });
        assert.equal(over72RegRes.status, 400, 'Password over 72 UTF-8 bytes must be rejected with 400');

        // Per-account cooldown on forgot-password even when IP rate-limit keys are cleared
        await clearEmailSendCooldown('password-reset', TEST_EMAIL);
        const firstForgotCooldownRes = await fetch(`${baseUrl}/api/v1/auth/forgot-password`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: TEST_EMAIL }),
        });
        assert.equal(firstForgotCooldownRes.status, 200);
        await clearRateLimits();
        const secondForgotCooldownRes = await fetch(`${baseUrl}/api/v1/auth/forgot-password`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: TEST_EMAIL }),
        });
        assert.equal(secondForgotCooldownRes.status, 429, 'Immediate repeated forgot-password for same account must hit 429 cooldown');
        console.log('✓ 72-byte password limit & per-account email cooldown verified');

        console.log('\n=============================================');
        console.log('🎉 ALL 27 INTEGRATION TESTS PASSED PERFECTLY!');
        console.log('=============================================');
    } finally {
        const usersToClean = await User.find({ email: { $in: [...createdTestEmails] } }).catch(() => []);
        for (const u of usersToClean) {
            await cleanupUserAuthRedisKeys(u.id, u.email).catch(() => {});
        }
        for (const email of createdTestEmails) {
            await cleanupUserAuthRedisKeys('nonexistent', email).catch(() => {});
        }
        const rlKeys = await redisClient.keys('ratelimit:*').catch(() => []);
        if (rlKeys.length > 0) await redisClient.del(rlKeys).catch(() => {});
        await User.deleteMany({ email: { $in: [...createdTestEmails] } }).catch(() => {});
        await new Promise<void>((resolve, reject) => {
            server.close((error) => error ? reject(error) : resolve());
        });
        if (redisClient.isOpen) await redisClient.quit();
        await mongoose.disconnect();
    }
};

runTests().catch((err) => {
    console.error('Test Suite Failed:', err);
    process.exitCode = 1;
});
