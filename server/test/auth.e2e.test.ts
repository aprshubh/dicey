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

const runTests = async () => {
    console.log('--- STARTING PRODUCTION AUTH TEST SUITE ---');

    await connectDB(config.mongoUri);
    await connectRedis();

    // Clean up any test user if exists
    await User.deleteMany({ email: { $regex: /^test_/ } });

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

        // 3. Successful registration
        console.log('\n[3] Testing successful registration...');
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
        assert.ok(regData.data.tokens.accessToken);
        assert.ok(regData.data.tokens.refreshToken);
        assert.equal(regData.data.user.password, undefined); // Ensure password hash is NOT leaked

        const cookies = regRes.headers.get('set-cookie');
        assert.ok(cookies, 'Cookies must be set on register');
        assert.ok(cookies.includes('refreshToken='), 'refreshToken cookie must be present');
        assert.ok(cookies.includes('accessToken='), 'accessToken cookie must be present');
        console.log('✓ User registered and cookies set properly');
        const unverifiedMeRes = await fetch(baseUrl + '/api/v1/auth/me', {
            headers: { Authorization: 'Bearer ' + regData.data.tokens.accessToken },
        });
        assert.equal(unverifiedMeRes.status, 401);
        assert.equal((await unverifiedMeRes.json()).code, 'EMAIL_NOT_VERIFIED');

        const unverifiedLoginRes = await fetch(baseUrl + '/api/v1/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: TEST_EMAIL, password: TEST_PASSWORD }),
        });
        assert.equal(unverifiedLoginRes.status, 401);
        assert.equal((await unverifiedLoginRes.json()).code, 'EMAIL_NOT_VERIFIED');

        const verificationToken = regData.data.verificationToken;
        assert.ok(verificationToken, 'A development verification token must be returned');
        const verifyRes = await fetch(`${baseUrl}/api/v1/auth/verify-email`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ token: verificationToken }),
        });
        assert.equal(verifyRes.status, 200);
        const reusedVerificationRes = await fetch(baseUrl + '/api/v1/auth/verify-email', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ token: verificationToken }),
        });
        assert.equal(reusedVerificationRes.status, 401);
        assert.equal((await reusedVerificationRes.json()).code, 'EMAIL_VERIFICATION_TOKEN_INVALID');
        console.log('✓ Email verification and single-use token behavior succeeded');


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
        const dupData = await dupRes.json();
        assert.equal(dupData.success, false);
        assert.equal(dupData.code, 'CONFLICT');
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
        const badLoginData = await badLoginRes.json();
        assert.equal(badLoginData.success, false);
        assert.equal(badLoginData.code, 'INVALID_CREDENTIALS');
        console.log('✓ Invalid login rejected');

        // 6. Successful login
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
        assert.ok(loginData.data.tokens.accessToken);
        assert.ok(loginData.data.tokens.refreshToken);

        let accessToken = loginData.data.tokens.accessToken;
        let refreshToken = loginData.data.tokens.refreshToken;
        console.log('✓ Login successful');

        // 7. Protected route /me with Bearer token
        console.log('\n[7] Testing GET /me with Bearer token...');
        const meRes = await fetch(`${baseUrl}/api/v1/auth/me`, {
            headers: { Authorization: `Bearer ${accessToken}` },
        });
        assert.equal(meRes.status, 200);
        const meData = await meRes.json();
        assert.equal(meData.success, true);
        assert.equal(meData.data.user.email, TEST_EMAIL.toLowerCase());
        console.log('✓ Authenticated request succeeded');

        // 8. Protected route /me without token (should fail 401)
        console.log('\n[8] Testing GET /me without token...');
        const unauthRes = await fetch(`${baseUrl}/api/v1/auth/me`);
        assert.equal(unauthRes.status, 401);
        const unauthData = await unauthRes.json();
        assert.equal(unauthData.code, 'TOKEN_MISSING');
        console.log('✓ Unauthenticated request rejected');

        // 9. Update profile
        console.log('\n[9] Testing PATCH /me (update profile)...');
        const updateRes = await fetch(`${baseUrl}/api/v1/auth/me`, {
            method: 'PATCH',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${accessToken}`,
            },
            body: JSON.stringify({ name: 'Updated Name' }),
        });
        assert.equal(updateRes.status, 200);
        const updateData = await updateRes.json();
        assert.equal(updateData.data.user.name, 'Updated Name');
        console.log('✓ Profile update succeeded');

        // 10. Token Refresh and Rotation
        console.log('\n[10] Testing POST /refresh-token (Rotation)...');
        const oldRefreshToken = refreshToken;
        const refreshRequest = () => fetch(`${baseUrl}/api/v1/auth/refresh-token`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ refreshToken: oldRefreshToken }),
        });
        const [refreshRes, parallelRefreshRes] = await Promise.all([
            refreshRequest(),
            refreshRequest(),
        ]);
        assert.equal(refreshRes.status, 200);
        assert.equal(parallelRefreshRes.status, 200, 'parallel refresh retry should reuse the canonical rotated session');
        const refreshData = await refreshRes.json();
        const parallelRefreshData = await parallelRefreshRes.json();
        assert.ok(refreshData.data.tokens.accessToken);
        assert.ok(refreshData.data.tokens.refreshToken);
        assert.ok(parallelRefreshData.data.tokens.refreshToken);
        assert.notEqual(refreshData.data.tokens.refreshToken, oldRefreshToken, 'Refresh token must be rotated');
        const refreshJti = JSON.parse(Buffer.from(refreshData.data.tokens.refreshToken.split('.')[1], 'base64url').toString()).jti;
        const parallelJti = JSON.parse(Buffer.from(parallelRefreshData.data.tokens.refreshToken.split('.')[1], 'base64url').toString()).jti;
        assert.equal(refreshJti, parallelJti, 'parallel retries must share the canonical rotated session');

        accessToken = refreshData.data.tokens.accessToken;
        refreshToken = refreshData.data.tokens.refreshToken;
        console.log('✓ Atomic refresh rotation and concurrent retry succeeded');

        // 11. Security Theft Detection: Reusing old rotated refresh token
        console.log('\n[11] Testing Security: Refresh Token Reuse Detection...');
        await new Promise((resolve) => setTimeout(resolve, 3_100));
        const reuseRes = await fetch(`${baseUrl}/api/v1/auth/refresh-token`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ refreshToken: oldRefreshToken }),
        });
        assert.equal(reuseRes.status, 401);
        const reuseData = await reuseRes.json();
        assert.equal(reuseData.code, 'TOKEN_REUSE_DETECTED');
        console.log('✓ Stolen / reused token detected & sessions revoked');

        // Since reuse detection revokes all sessions, the active refreshToken should now also be invalidated
        const invalidatedRes = await fetch(`${baseUrl}/api/v1/auth/refresh-token`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ refreshToken }),
        });
        assert.equal(invalidatedRes.status, 401);
        console.log('✓ Verification confirmed: All user sessions purged upon reuse detection');

        // 12. Re-login to get fresh tokens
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
        const reloginData = await reloginRes.json();
        accessToken = reloginData.data.tokens.accessToken;
        refreshToken = reloginData.data.tokens.refreshToken;

        // 13. Change Password
        console.log('\n[13] Testing POST /change-password...');
        const changePassRes = await fetch(`${baseUrl}/api/v1/auth/change-password`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${accessToken}`,
            },
            body: JSON.stringify({
                currentPassword: TEST_PASSWORD,
                newPassword: TEST_NEW_PASSWORD,
            }),
        });
        assert.equal(changePassRes.status, 200);
        const changePassData = await changePassRes.json();
        assert.ok(changePassData.data.tokens.accessToken);
        accessToken = changePassData.data.tokens.accessToken;
        refreshToken = changePassData.data.tokens.refreshToken;
        console.log('✓ Password changed successfully');

        // 14. Forgot Password & Reset Password
        console.log('\n[14] Testing Forgot & Reset Password Flow...');
        const forgotRes = await fetch(`${baseUrl}/api/v1/auth/forgot-password`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: TEST_EMAIL }),
        });
        assert.equal(forgotRes.status, 200);
        const forgotData = await forgotRes.json();
        const resetToken = forgotData.data?.resetToken;
        assert.ok(resetToken, 'Reset token should be generated');

        const RESET_FINAL_PASSWORD = 'FinalPassword999!';
        const resetRes = await fetch(`${baseUrl}/api/v1/auth/reset-password`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                token: resetToken,
                newPassword: RESET_FINAL_PASSWORD,
            }),
        });
        assert.equal(resetRes.status, 200);
        console.log('✓ Password successfully reset via reset token');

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
        const finalLoginData = await finalLoginRes.json();
        accessToken = finalLoginData.data.tokens.accessToken;
        refreshToken = finalLoginData.data.tokens.refreshToken;
        console.log('✓ Login with newly reset password confirmed');

        // 16. Logout & Access Token Blacklisting
        console.log('\n[16] Testing Logout & Instant Token Blacklist...');
        const logoutRes = await fetch(`${baseUrl}/api/v1/auth/logout`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${accessToken}`,
            },
            body: JSON.stringify({ refreshToken }),
        });
        assert.equal(logoutRes.status, 200);

        // Verify blacklisted access token is immediately rejected on /me
        const afterLogoutMeRes = await fetch(`${baseUrl}/api/v1/auth/me`, {
            headers: { Authorization: `Bearer ${accessToken}` },
        });
        assert.equal(afterLogoutMeRes.status, 401);
        const afterLogoutData = await afterLogoutMeRes.json();
        assert.equal(afterLogoutData.code, 'TOKEN_REVOKED');
        console.log('✓ Logout and access token blacklisting verified');

        // Clean up test user
        await User.deleteMany({ email: { $regex: /^test_/ } });

        console.log('\n=============================================');
        console.log('🎉 ALL 16 INTEGRATION TESTS PASSED PERFECTLY!');
        console.log('=============================================');
    } finally {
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
