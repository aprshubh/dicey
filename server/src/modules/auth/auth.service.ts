import bcrypt from 'bcryptjs';
import User from './auth.model.js';
import {
    AppError,
    ConflictError,
    NotFoundError,
    UnauthorizedError,
} from '../../shared/errors/index.js';
import {
    generateTokenId,
    generateTokenPair,
    verifyAccessToken,
    verifyRefreshToken,
} from './utils/token.util.js';
import {
    storeRefreshToken,
    validateAndRotateRefreshToken,
    revokeRefreshToken,
    revokeAllUserSessions,
    createPasswordResetToken,
    verifyAndConsumePasswordResetToken,
    blacklistAccessToken,
    createEmailVerificationToken,
    verifyAndConsumeEmailToken,
    createDeleteAccountToken,
    verifyAndConsumeDeleteAccountToken,
    assertDeleteAccountOtpDailyLimitNotReached,
    consumeDeleteAccountOtpDailyQuota,
    rollbackDeleteAccountOtpDailyQuota,
    cleanupUserAuthRedisKeys,
    DELETE_ACCOUNT_OTP_TTL_SECONDS,
    invalidateUserAuthStatus,
    assertOtpNotLocked,
    recordOtpFailure,
    clearOtpAttempts,
    assertEmailSendNotOnCooldown,
    clearEmailSendCooldown,
} from './utils/redis-token.util.js';
import type {
    RegisterInput,
    LoginInput,
    ChangePasswordInput,
    ResetPasswordInput,
    UpdateProfileInput,
} from './auth.validator.js';
import type { ITokenPair, IUserResponse } from './auth.types.js';
import config from '../../config/config.js';
import { redisClient } from '../../config/redis.js';
import { sendEmail } from '../../shared/services/email.service.js';
import { closeUserRealtimeConnections } from '../realtime/websocket.server.js';
import { Friendship } from '../friends/friendship.model.js';
import { MatchHistory } from '../matches/match-history.model.js';

// Constant dummy bcrypt hash so unknown-email login takes the same time as a real password check
const DUMMY_PASSWORD_HASH = '$2b$12$C6UzMDM.H6dfI/f/IKxGhu6d2wF7j1lO/Q2P8V9r6z0kH2L3r4S5e';
const FORGOT_PASSWORD_MESSAGE = 'If an active account exists with that email, a password reset code has been sent.';
const RESEND_VERIFICATION_MESSAGE = 'If an unverified account exists with that email, a verification code has been sent.';

export interface RequestMetadata {
    userAgent?: string;
    ipAddress?: string;
}

export class AuthService {
    public async register(
        input: RegisterInput
    ): Promise<{ user: IUserResponse; emailSent: boolean; verificationToken?: string }> {
        const existingUser = await User.findOne({ email: input.email.toLowerCase() });
        if (existingUser) {
            throw new ConflictError('A user with this email address already exists');
        }

        const normalizedUsername = input.username?.trim().toLowerCase();
        if (normalizedUsername) {
            const existingUsername = await User.findOne({ username: normalizedUsername });
            if (existingUsername) {
                throw new ConflictError('This username is already taken');
            }
        }

        const user = new User({
            name: input.name,
            ...(normalizedUsername ? { username: normalizedUsername } : {}),
            email: input.email.toLowerCase(),
            password: input.password,
        });

        await user.save();

        const verificationToken = await createEmailVerificationToken(user.id);
        let emailSent = false;
        if (config.resendApiKey && config.mailFrom) {
            try {
                emailSent = await sendEmail({
                    to: user.email,
                    subject: 'Your Dicey verification code',
                    html: `<p>Welcome to Dicey!</p><p>Your 6-digit verification code is:</p><h2 style="letter-spacing:6px;font-family:monospace;">${verificationToken}</h2><p>This code expires in 15 minutes.</p>`,
                });
            } catch (error) {
                // Keep account recoverable via /auth/resend-verification instead of failing registration permanently
                console.error('Email verification delivery failed during registration:', error);
            }
        }

        return {
            user: user.toJSON() as unknown as IUserResponse,
            emailSent,
            ...(!config.isProduction && !emailSent ? { verificationToken } : {}),
        };
    }


    public async verifyEmail(token: string, email: string): Promise<{ message: string }> {
        const normalizedEmail = email.trim().toLowerCase();
        await assertOtpNotLocked('verification', normalizedEmail);

        const user = await User.findOne({ email: normalizedEmail });
        if (!user || !user.isActive) {
            await recordOtpFailure('verification', normalizedEmail);
            throw new UnauthorizedError(
                'Verification OTP is invalid or has expired',
                'EMAIL_VERIFICATION_TOKEN_INVALID',
            );
        }

        try {
            await verifyAndConsumeEmailToken(user.id, token);
        } catch (error) {
            await recordOtpFailure('verification', normalizedEmail, user.id);
            throw error;
        }

        if (!user.isVerified) {
            user.isVerified = true;
            await user.save();
            await invalidateUserAuthStatus(user.id);
        }
        await clearOtpAttempts('verification', user.email);
        return { message: 'Email address verified successfully.' };
    }

    public async resendVerification(email: string): Promise<{ message: string; verificationToken?: string }> {
        const normalizedEmail = email.trim().toLowerCase();
        await assertEmailSendNotOnCooldown('verification', normalizedEmail);

        const user = await User.findOne({ email: normalizedEmail });
        if (!user || !user.isActive || user.isVerified) {
            return { message: RESEND_VERIFICATION_MESSAGE };
        }

        const verificationToken = await createEmailVerificationToken(user.id);
        await clearOtpAttempts('verification', normalizedEmail);
        if (config.resendApiKey && config.mailFrom) {
            try {
                const sent = await sendEmail({
                    to: user.email,
                    subject: 'Your Dicey verification code',
                    html: `<p>Your 6-digit verification code is:</p><h2 style="letter-spacing:6px;font-family:monospace;">${verificationToken}</h2><p>This code expires in 15 minutes.</p>`,
                });
                if (sent) return { message: RESEND_VERIFICATION_MESSAGE };
            } catch (error) {
                await clearEmailSendCooldown('verification', normalizedEmail);
                console.error('Email verification resend failed:', error);
                throw new AppError(
                    'Failed to send verification email. Please verify your email domain configuration or try again.',
                    502,
                    'EMAIL_DELIVERY_FAILED',
                );
            }
        }
        return !config.isProduction
            ? { message: RESEND_VERIFICATION_MESSAGE, verificationToken }
            : { message: RESEND_VERIFICATION_MESSAGE };
    }

    public async login(
        input: LoginInput,
        metadata: RequestMetadata = {}
    ): Promise<{ user: IUserResponse; tokens: ITokenPair }> {
        const user = await User.findOne({ email: input.email.toLowerCase() }).select('+password +authVersion');
        if (!user) {
            await bcrypt.compare(input.password, DUMMY_PASSWORD_HASH);
            throw new UnauthorizedError('Invalid email or password', 'INVALID_CREDENTIALS');
        }

        const isPasswordValid = await user.comparePassword(input.password);
        if (!isPasswordValid) {
            throw new UnauthorizedError('Invalid email or password', 'INVALID_CREDENTIALS');
        }

        if (!user.isActive) {
            throw new UnauthorizedError('Your account has been deactivated. Please contact support.', 'ACCOUNT_DEACTIVATED');
        }
        if (!user.isVerified) {
            throw new UnauthorizedError('Please verify your email address before signing in.', 'EMAIL_NOT_VERIFIED');
        }

        user.lastLogin = new Date();
        user.authVersion = (user.authVersion ?? 0) + 1;
        await user.save();

        // Enforce single active device/session per account: revoke prior sessions and close older realtime sockets
        await revokeAllUserSessions(user.id);
        await invalidateUserAuthStatus(user.id);
        closeUserRealtimeConnections(user.id, 4001, 'Signed in on another device');

        const tokenId = generateTokenId();
        const tokens = generateTokenPair(
            {
                userId: user.id,
                email: user.email,
                role: user.role,
                authVersion: user.authVersion,
            },
            tokenId
        );

        await storeRefreshToken(user.id, tokenId, metadata);

        return {
            user: user.toJSON() as unknown as IUserResponse,
            tokens,
        };
    }

    public async refreshTokens(
        refreshToken: string,
        metadata: RequestMetadata = {},
        graceSeconds?: number,
    ): Promise<{ tokens: ITokenPair }> {
        const decoded = verifyRefreshToken(refreshToken);

        const user = await User.findById(decoded.userId).select('+isActive +isVerified +authVersion');
        if (!user) {
            throw new UnauthorizedError('The user associated with this token no longer exists', 'USER_NOT_FOUND');
        }

        if (!user.isActive) {
            closeUserRealtimeConnections(user.id, 1008, 'Account deactivated');
            throw new UnauthorizedError('Your account has been deactivated.', 'ACCOUNT_DEACTIVATED');
        }
        if (!user.isVerified) {
            throw new UnauthorizedError('Please verify your email address before refreshing a session.', 'EMAIL_NOT_VERIFIED');
        }
        if ((decoded.authVersion ?? 0) !== (user.authVersion ?? 0)) {
            await revokeRefreshToken(decoded.userId, decoded.jti);
            closeUserRealtimeConnections(user.id, 1008, 'Session revoked');
            throw new UnauthorizedError('Session has been revoked. Please sign in again.', 'SESSION_REVOKED');
        }

        const newTokenId = generateTokenId();

        // Performs token rotation and reuse detection (theft protection)
        let rotatedTokenId: string;
        try {
            rotatedTokenId = await validateAndRotateRefreshToken(
                decoded.userId,
                decoded.jti,
                newTokenId,
                metadata,
                graceSeconds,
            );
        } catch (error) {
            if (error instanceof UnauthorizedError && error.code === 'TOKEN_REUSE_DETECTED') {
                await User.updateOne({ _id: user.id }, { $inc: { authVersion: 1 } });
                await invalidateUserAuthStatus(user.id);
                closeUserRealtimeConnections(user.id, 1008, 'Security violation: session revoked');
            }
            throw error;
        }

        const tokens = generateTokenPair(
            {
                userId: user.id,
                email: user.email,
                role: user.role,
                authVersion: user.authVersion ?? 0,
            },
            rotatedTokenId
        );

        return { tokens };
    }

    public async logout(refreshToken?: string, accessToken?: string): Promise<void> {
        const revokedUserIds = new Set<string>();

        if (refreshToken) {
            let decodedUserId: string | undefined;
            let decodedJti: string | undefined;
            try {
                const decoded = verifyRefreshToken(refreshToken);
                decodedUserId = decoded.userId;
                decodedJti = decoded.jti;
            } catch {
                // Ignore invalid or expired JWT signature/format on logout to allow idempotent logout
            }

            if (decodedUserId && decodedJti) {
                revokedUserIds.add(decodedUserId);
                await revokeRefreshToken(decodedUserId, decodedJti);
            }
        }

        if (accessToken) {
            let decodedUserId: string | undefined;
            let decodedExp: number | undefined;
            try {
                const decoded = verifyAccessToken(accessToken) as { userId?: string; exp?: number };
                decodedUserId = decoded.userId;
                decodedExp = decoded.exp;
            } catch {
                // Ignore invalid or expired access tokens on logout so attacker-crafted JWTs cannot fill Redis
            }

            if (decodedUserId) {
                revokedUserIds.add(decodedUserId);
            }
            if (decodedUserId || typeof decodedExp === 'number') {
                await blacklistAccessToken(accessToken, decodedExp);
            }
        }

        for (const userId of revokedUserIds) {
            closeUserRealtimeConnections(userId, 1008, 'User logged out');
        }
    }

    public async logoutAll(userId: string): Promise<void> {
        await User.updateOne({ _id: userId }, { $inc: { authVersion: 1 } });
        await revokeAllUserSessions(userId);
        closeUserRealtimeConnections(userId, 1008, 'All sessions terminated');
    }

    public async changePassword(
        userId: string,
        input: ChangePasswordInput,
        metadata: RequestMetadata = {}
    ): Promise<{ tokens: ITokenPair }> {
        const user = await User.findById(userId).select('+password +authVersion');
        if (!user) {
            throw new NotFoundError('User not found');
        }

        const isMatch = await user.comparePassword(input.currentPassword);
        if (!isMatch) {
            throw new UnauthorizedError('Incorrect current password', 'INVALID_PASSWORD');
        }

        user.password = input.newPassword;
        user.authVersion = (user.authVersion ?? 0) + 1;
        await user.save();

        // Revoke all existing sessions across devices, invalidate cached user status, and terminate old WebSockets
        await revokeAllUserSessions(userId);
        closeUserRealtimeConnections(userId, 1008, 'Password changed');

        // Issue new session for current device
        const tokenId = generateTokenId();
        const tokens = generateTokenPair(
            {
                userId: user.id,
                email: user.email,
                role: user.role,
                authVersion: user.authVersion,
            },
            tokenId
        );

        await storeRefreshToken(user.id, tokenId, metadata);

        return { tokens };
    }

    public async forgotPassword(
        email: string
    ): Promise<{ message: string; resetToken?: string }> {
        const normalizedEmail = email.trim().toLowerCase();
        await assertEmailSendNotOnCooldown('password-reset', normalizedEmail);

        const user = await User.findOne({ email: normalizedEmail });
        if (!user || !user.isActive) {
            return { message: FORGOT_PASSWORD_MESSAGE };
        }

        const resetToken = await createPasswordResetToken(user.id, 900);
        await clearOtpAttempts('password-reset', normalizedEmail);

        if (config.resendApiKey && config.mailFrom) {
            try {
                await sendEmail({
                    to: user.email,
                    subject: 'Your Dicey password reset code',
                    html: `<p>We received a request to reset your Dicey password.</p><p>Your 6-digit reset code is:</p><h2 style="letter-spacing:6px;font-family:monospace;">${resetToken}</h2><p>This code expires in 15 minutes. If you did not request this, you can ignore this email.</p>`,
                });
            } catch (error) {
                await clearEmailSendCooldown('password-reset', normalizedEmail);
                console.error('Password reset email delivery failed:', error);
                throw new AppError(
                    'Failed to send reset code email. Please check email delivery configuration or try again.',
                    502,
                    'EMAIL_DELIVERY_FAILED',
                );
            }
            if (config.isProduction) {
                return { message: FORGOT_PASSWORD_MESSAGE };
            }
        } else if (config.isProduction) {
            return { message: FORGOT_PASSWORD_MESSAGE };
        }

        return {
            message: FORGOT_PASSWORD_MESSAGE,
            resetToken,
        };
    }

    public async resetPassword(input: ResetPasswordInput): Promise<{ message: string }> {
        const normalizedEmail = input.email.trim().toLowerCase();
        await assertOtpNotLocked('password-reset', normalizedEmail);

        const user = await User.findOne({ email: normalizedEmail }).select('+authVersion');
        if (!user || !user.isActive) {
            await recordOtpFailure('password-reset', normalizedEmail);
            throw new UnauthorizedError(
                'Password reset OTP is invalid or has expired',
                'RESET_TOKEN_INVALID',
            );
        }

        try {
            await verifyAndConsumePasswordResetToken(user.id, input.token);
        } catch (error) {
            await recordOtpFailure('password-reset', normalizedEmail, user.id);
            throw error;
        }

        user.password = input.newPassword;
        user.authVersion = (user.authVersion ?? 0) + 1;
        await user.save();

        // Terminate all sessions, invalidate cached status, and close active WebSockets upon password reset
        await revokeAllUserSessions(user.id);
        closeUserRealtimeConnections(user.id, 1008, 'Password reset');
        await clearOtpAttempts('password-reset', user.email);
        await clearEmailSendCooldown('password-reset', normalizedEmail);

        return {
            message: 'Password has been successfully reset. Please sign in with your new password.',
        };
    }

    public async getProfile(userId: string): Promise<IUserResponse> {
        const user = await User.findById(userId);
        if (!user) {
            throw new NotFoundError('User not found');
        }

        return user.toJSON() as unknown as IUserResponse;
    }

    public async checkUsernameAvailability(
        username: string,
        excludeUserId?: string,
    ): Promise<{ username: string; available: boolean }> {
        const normalized = username.trim().toLowerCase();
        const query: Record<string, unknown> = { username: normalized };
        if (excludeUserId) {
            query._id = { $ne: excludeUserId };
        }
        const existing = await User.findOne(query).select('_id').lean();
        return { username: normalized, available: !existing };
    }

    public async updateProfile(userId: string, input: UpdateProfileInput): Promise<IUserResponse> {
        const user = await User.findById(userId);
        if (!user) {
            throw new NotFoundError('User not found');
        }

        if (input.name) {
            user.name = input.name;
        }

        if (input.username !== undefined) {
            const normalizedUsername = input.username.trim().toLowerCase();
            if (normalizedUsername !== user.username) {
                const existingUsername = await User.findOne({
                    username: normalizedUsername,
                    _id: { $ne: userId },
                }).select('_id').lean();
                if (existingUsername) {
                    throw new ConflictError('This username is already taken');
                }
                user.username = normalizedUsername;
            }
        }

        await user.save();
        await invalidateUserAuthStatus(userId);

        return user.toJSON() as unknown as IUserResponse;
    }

    public async requestDeleteAccountOtp(userId: string): Promise<{
        message: string;
        remainingToday: number;
        dailyLimit: number;
        expiresInSeconds: number;
        cooldownSeconds: number;
        deleteToken?: string;
    }> {
        const user = await User.findById(userId);
        if (!user || !user.isActive) {
            throw new NotFoundError('User not found');
        }

        // Check daily limit first so hitting the daily cap reports the 24h reset instead of a 60s cooldown
        await assertDeleteAccountOtpDailyLimitNotReached(user.id);
        await assertEmailSendNotOnCooldown('delete-account', user.email);

        let quota: { remainingToday: number; dailyLimit: number };
        try {
            quota = await consumeDeleteAccountOtpDailyQuota(user.id);
        } catch (error) {
            await clearEmailSendCooldown('delete-account', user.email);
            throw error;
        }

        const deleteToken = await createDeleteAccountToken(user.id, DELETE_ACCOUNT_OTP_TTL_SECONDS);
        await clearOtpAttempts('delete-account', user.email);

        let emailSent = false;
        if (config.resendApiKey && config.mailFrom) {
            try {
                emailSent = await sendEmail({
                    to: user.email,
                    subject: 'Your Dicey account deletion code',
                    html: `<p>We received a request to permanently delete your Dicey account.</p><p>Your 6-digit confirmation code is:</p><h2 style="letter-spacing:6px;font-family:monospace;">${deleteToken}</h2><p>This code expires in 10 minutes. If you did not request this, please ignore this email and change your password.</p>`,
                });
            } catch (error) {
                await clearEmailSendCooldown('delete-account', user.email);
                await rollbackDeleteAccountOtpDailyQuota(user.id);
                console.error('Delete account OTP email delivery failed:', error);
                throw new AppError(
                    'Failed to send account deletion code email. Please try again later.',
                    502,
                    'EMAIL_DELIVERY_FAILED',
                );
            }
        }

        const message = 'A 6-digit account deletion code has been sent to your email address.';
        return {
            message,
            remainingToday: quota.remainingToday,
            dailyLimit: quota.dailyLimit,
            expiresInSeconds: DELETE_ACCOUNT_OTP_TTL_SECONDS,
            cooldownSeconds: 60,
            ...(!config.isProduction && !emailSent ? { deleteToken } : {}),
        };
    }

    public async confirmDeleteAccount(
        userId: string,
        otp: string,
        accessToken?: string,
    ): Promise<{ message: string }> {
        const user = await User.findById(userId);
        if (!user) {
            throw new NotFoundError('User not found');
        }

        const normalizedEmail = user.email.trim().toLowerCase();
        await assertOtpNotLocked('delete-account', normalizedEmail);

        try {
            await verifyAndConsumeDeleteAccountToken(user.id, otp);
        } catch (error) {
            await recordOtpFailure('delete-account', normalizedEmail, user.id);
            throw error;
        }

        // Remove friendships and anonymize historical match entries so opponents' stats stay intact
        await Promise.all([
            Friendship.deleteMany({ $or: [{ requester: user._id }, { recipient: user._id }] }),
            MatchHistory.updateMany(
                { 'players.userId': user.id },
                { $set: { 'players.$[p].name': 'Deleted Player' } },
                { arrayFilters: [{ 'p.userId': user.id }] },
            ),
        ]);

        await User.deleteOne({ _id: user._id });

        if (accessToken) {
            let decodedExp: number | undefined;
            try {
                const decoded = verifyAccessToken(accessToken) as { exp?: number };
                decodedExp = decoded.exp;
            } catch {
                // Ignore if already expired
            }
            await blacklistAccessToken(accessToken, decodedExp);
        }

        await cleanupUserAuthRedisKeys(user.id, normalizedEmail);
        if (redisClient.isReady) {
            await redisClient.del(`dicey:room-invites:${user.id}`);
        }
        closeUserRealtimeConnections(user.id, 1008, 'Account deleted');

        return {
            message: 'Your account has been permanently deleted.',
        };
    }
}

export const authService = new AuthService();
export default authService;
