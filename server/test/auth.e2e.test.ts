import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { createServer } from 'node:http';
import app from '../src/app/app.js';
import connectDB from '../src/config/db.js';
import connectRedis, { redisClient } from '../src/config/redis.js';
import config from '../src/config/config.js';
import User from '../src/auth/auth.model.js';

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

const runTests = async () => {
    if (config.isProduction) {
        throw new Error('Refusing to run e2e tests in production mode.');
    }
    console.log('--- STARTING PRODUCTION AUTH TEST SUITE ---');

    await connectDB(config.mongoUri);
    await connectRedis();

    const createdTestEmails = new Set<string>([TEST_EMAIL.toLowerCase()]);

    const server = createServer(app);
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

        // 10. Token Refresh and Rotation
        console.log('\n[10] Testing POST /refresh-token (Rotation)...');
        const oldRefreshToken = session.refreshToken;
        const refreshRes = await fetch(`${baseUrl}/api/v1/auth/refresh-token`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Cookie: session.header,
            },
        });
        assert.equal(refreshRes.status, 200);
        session = extractCookies(refreshRes);
        assert.ok(session.accessToken);
        assert.ok(session.refreshToken);
        assert.notEqual(session.refreshToken, oldRefreshToken, 'Refresh token must be rotated');
        console.log('✓ Atomic refresh rotation succeeded');

        // 11. Security Theft Detection: Reusing old rotated refresh token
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

        // 12. Re-login to get fresh cookies
        console.log('\n[12] Re-logging in...');
        const reloginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                email: TEST_EMAIL,
                password: TEST_PASSWORD,
            }),
        });
        assert.equal(reloginRes.status, 200);
        session = extractCookies(reloginRes);

        // 13. Change Password
        console.log('\n[13] Testing POST /change-password...');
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
        console.log('✓ Password changed successfully');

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

        const logoutAllRes = await fetch(`${baseUrl}/api/v1/auth/logout-all`, {
            method: 'POST',
            headers: { Cookie: deviceA.header },
        });
        assert.equal(logoutAllRes.status, 200);

        const deviceBMeAfter = await fetch(`${baseUrl}/api/v1/auth/me`, {
            headers: { Cookie: deviceB.header },
        });
        assert.equal(deviceBMeAfter.status, 401);
        assert.equal((await deviceBMeAfter.json()).code, 'SESSION_REVOKED');
        console.log('✓ Logout-All immediately revoked other device access tokens');

        // 18. Account-level OTP attempt lockout (5 wrong attempts invalidates OTP & blocks)
        console.log('\n[18] Testing account-level OTP brute-force lockout...');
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
        console.log('✓ Account-level 5-attempt OTP lockout verified');

        console.log('\n=============================================');
        console.log('🎉 ALL 18 INTEGRATION TESTS PASSED PERFECTLY!');
        console.log('=============================================');
    } finally {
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
