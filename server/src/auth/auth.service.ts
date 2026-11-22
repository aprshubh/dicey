import bcrypt from 'bcryptjs';
import User from './auth.model.js';
import {
    AppError,
    BadRequestError,
    ConflictError,
    NotFoundError,
    UnauthorizedError,
} from './auth.errors.js';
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
    invalidateUserAuthStatus,
    assertOtpNotLocked,
    recordOtpFailure,
    clearOtpAttempts,
} from './utils/redis-token.util.js';
import type {
    RegisterInput,
    LoginInput,
    ChangePasswordInput,
    ResetPasswordInput,
    UpdateProfileInput,
} from './auth.validator.js';
import type { ITokenPair, IUserResponse } from './auth.types.js';
import config from '../config/config.js';
import { sendEmail } from '../notifications/email.service.js';

// Constant dummy bcrypt hash so unknown-email login takes the same time as a real password check
const DUMMY_PASSWORD_HASH = '$2b$12$C6UzMDM.H6dfI/f/IKxGhu6d2wF7j1lO/Q2P8V9r6z0kH2L3r4S5e';
const FORGOT_PASSWORD_MESSAGE = 'If an active account exists with that email, a password reset code has been sent.';

export interface RequestMetadata {
    userAgent?: string;
    ipAddress?: string;
}

export class AuthService {
    public async register(
        input: RegisterInput
    ): Promise<{ user: IUserResponse; verificationToken?: string }> {
        const existingUser = await User.findOne({ email: input.email.toLowerCase() });
        if (existingUser) {
            throw new ConflictError('A user with this email address already exists');
        }

        const user = new User({
            name: input.name,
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
        const message = 'Verification code has been sent to your email.';
        const user = await User.findOne({ email: email.toLowerCase() });
        if (!user) {
            throw new NotFoundError('No account found with this email address. Please register first.');
        }
        if (!user.isActive) {
            throw new UnauthorizedError('Your account has been deactivated. Please contact support.', 'ACCOUNT_DEACTIVATED');
        }
        if (user.isVerified) {
            throw new BadRequestError('This email is already verified. Please sign in.');
        }

        const verificationToken = await createEmailVerificationToken(user.id);
        if (config.resendApiKey && config.mailFrom) {
            try {
                const sent = await sendEmail({
                    to: user.email,
                    subject: 'Your Dicey verification code',
                    html: `<p>Your 6-digit verification code is:</p><h2 style="letter-spacing:6px;font-family:monospace;">${verificationToken}</h2><p>This code expires in 15 minutes.</p>`,
                });
                if (sent) return { message };
            } catch (error) {
                console.error('Email verification resend failed:', error);
                throw new AppError(
                    'Failed to send verification email. Please verify your email domain configuration or try again.',
                    502,
                    'EMAIL_DELIVERY_FAILED',
                );
            }
        }
        return !config.isProduction ? { message, verificationToken } : { message };
    }

    public async login(
        input: LoginInput,
        metadata: RequestMetadata = {}
    ): Promise<{ user: IUserResponse; tokens: ITokenPair }> {
        const user = await User.findOne({ email: input.email.toLowerCase() }).select('+password');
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
        await user.save();

        const tokenId = generateTokenId();
        const tokens = generateTokenPair(
            {
                userId: user.id,
                email: user.email,
                role: user.role,
                authVersion: user.authVersion ?? 0,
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
        metadata: RequestMetadata = {}
    ): Promise<{ tokens: ITokenPair }> {
        const decoded = verifyRefreshToken(refreshToken);

        const user = await User.findById(decoded.userId).select('+isActive +isVerified +authVersion');
        if (!user) {
            throw new UnauthorizedError('The user associated with this token no longer exists', 'USER_NOT_FOUND');
        }

        if (!user.isActive) {
            throw new UnauthorizedError('Your account has been deactivated.', 'ACCOUNT_DEACTIVATED');
        }
        if (!user.isVerified) {
            throw new UnauthorizedError('Please verify your email address before refreshing a session.', 'EMAIL_NOT_VERIFIED');
        }

        const newTokenId = generateTokenId();

        // Performs token rotation and reuse detection (theft protection)
        let rotatedTokenId: string;
        try {
            rotatedTokenId = await validateAndRotateRefreshToken(decoded.userId, decoded.jti, newTokenId, metadata);
        } catch (error) {
            if (error instanceof UnauthorizedError && error.code === 'TOKEN_REUSE_DETECTED') {
                await User.updateOne({ _id: user.id }, { $inc: { authVersion: 1 } });
                await invalidateUserAuthStatus(user.id);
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
        if (refreshToken) {
            try {
                const decoded = verifyRefreshToken(refreshToken);
                await revokeRefreshToken(decoded.userId, decoded.jti);
            } catch {
                // Ignore decoding errors on logout to allow idempotent logout
            }
        }

        if (accessToken) {
            try {
                const decoded = verifyAccessToken(accessToken) as { exp?: number };
                await blacklistAccessToken(accessToken, decoded.exp);
            } catch {
                // Ignore invalid or expired access tokens on logout so attacker-crafted JWTs cannot fill Redis
            }
        }
    }

    public async logoutAll(userId: string): Promise<void> {
        await User.updateOne({ _id: userId }, { $inc: { authVersion: 1 } });
        await revokeAllUserSessions(userId);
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

        // Revoke all existing sessions across devices and invalidate cached user status
        await revokeAllUserSessions(userId);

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
        const user = await User.findOne({ email: email.toLowerCase() });
        if (!user) {
            throw new NotFoundError('No account found with this email address. Please register first.');
        }
        if (!user.isActive) {
            throw new UnauthorizedError('Your account has been deactivated. Please contact support.', 'ACCOUNT_DEACTIVATED');
        }

        const resetToken = await createPasswordResetToken(user.id, 900);

        if (config.resendApiKey && config.mailFrom) {
            try {
                await sendEmail({
                    to: user.email,
                    subject: 'Your Dicey password reset code',
                    html: `<p>We received a request to reset your Dicey password.</p><p>Your 6-digit reset code is:</p><h2 style="letter-spacing:6px;font-family:monospace;">${resetToken}</h2><p>This code expires in 15 minutes. If you did not request this, you can ignore this email.</p>`,
                });
            } catch (error) {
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

        // Terminate all sessions and invalidate cached status upon password reset
        await revokeAllUserSessions(user.id);
        await clearOtpAttempts('password-reset', user.email);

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

    public async updateProfile(userId: string, input: UpdateProfileInput): Promise<IUserResponse> {
        const user = await User.findById(userId);
        if (!user) {
            throw new NotFoundError('User not found');
        }

        if (input.name) {
            user.name = input.name;
        }

        await user.save();
        await invalidateUserAuthStatus(userId);

        return user.toJSON() as unknown as IUserResponse;
    }
}

export const authService = new AuthService();
export default authService;
