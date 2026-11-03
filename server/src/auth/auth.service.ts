import User from './auth.model.js';
import {
    ConflictError,
    NotFoundError,
    UnauthorizedError,
} from './auth.errors.js';
import {
    generateTokenId,
    generateTokenPair,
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

export interface RequestMetadata {
    userAgent?: string;
    ipAddress?: string;
}

export class AuthService {
    public async register(
        input: RegisterInput,
        metadata: RequestMetadata = {}
    ): Promise<{ user: IUserResponse; tokens: ITokenPair }> {
        const existingUser = await User.findOne({ email: input.email.toLowerCase() });
        if (existingUser) {
            throw new ConflictError('A user with this email address already exists');
        }

        const user = new User({
            name: input.name,
            email: input.email.toLowerCase(),
            password: input.password,
            lastLogin: new Date(),
        });

        await user.save();

        const tokenId = generateTokenId();
        const tokens = generateTokenPair(
            {
                userId: user.id,
                email: user.email,
                role: user.role,
            },
            tokenId
        );

        await storeRefreshToken(user.id, tokenId, metadata);

        return {
            user: user.toJSON() as unknown as IUserResponse,
            tokens,
        };
    }

    public async login(
        input: LoginInput,
        metadata: RequestMetadata = {}
    ): Promise<{ user: IUserResponse; tokens: ITokenPair }> {
        const user = await User.findOne({ email: input.email.toLowerCase() }).select('+password');
        if (!user) {
            throw new UnauthorizedError('Invalid email or password', 'INVALID_CREDENTIALS');
        }

        const isPasswordValid = await user.comparePassword(input.password);
        if (!isPasswordValid) {
            throw new UnauthorizedError('Invalid email or password', 'INVALID_CREDENTIALS');
        }

        if (!user.isActive) {
            throw new UnauthorizedError('Your account has been deactivated. Please contact support.', 'ACCOUNT_DEACTIVATED');
        }

        user.lastLogin = new Date();
        await user.save();

        const tokenId = generateTokenId();
        const tokens = generateTokenPair(
            {
                userId: user.id,
                email: user.email,
                role: user.role,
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

        const user = await User.findById(decoded.userId).select('+isActive');
        if (!user) {
            throw new UnauthorizedError('The user associated with this token no longer exists', 'USER_NOT_FOUND');
        }

        if (!user.isActive) {
            throw new UnauthorizedError('Your account has been deactivated.', 'ACCOUNT_DEACTIVATED');
        }

        const newTokenId = generateTokenId();

        // Performs token rotation and reuse detection (theft protection)
        await validateAndRotateRefreshToken(decoded.userId, decoded.jti, newTokenId, metadata);

        const tokens = generateTokenPair(
            {
                userId: user.id,
                email: user.email,
                role: user.role,
            },
            newTokenId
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
            await blacklistAccessToken(accessToken);
        }
    }

    public async logoutAll(userId: string): Promise<void> {
        await revokeAllUserSessions(userId);
    }

    public async changePassword(
        userId: string,
        input: ChangePasswordInput,
        metadata: RequestMetadata = {}
    ): Promise<{ tokens: ITokenPair }> {
        const user = await User.findById(userId).select('+password');
        if (!user) {
            throw new NotFoundError('User not found');
        }

        const isMatch = await user.comparePassword(input.currentPassword);
        if (!isMatch) {
            throw new UnauthorizedError('Incorrect current password', 'INVALID_PASSWORD');
        }

        user.password = input.newPassword;
        await user.save();

        // Revoke all existing sessions across devices
        await revokeAllUserSessions(userId);

        // Issue new session for current device
        const tokenId = generateTokenId();
        const tokens = generateTokenPair(
            {
                userId: user.id,
                email: user.email,
                role: user.role,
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
        if (!user || !user.isActive) {
            // Timing-safe response to avoid account enumeration
            return {
                message: 'If an active account exists with that email, a password reset link has been dispatched.',
            };
        }

        const resetToken = await createPasswordResetToken(user.id, 900);

        if (config.isProduction) {
            const resetUrl = `${config.appUrl!.replace(/\/$/, '')}/reset-password?token=${encodeURIComponent(resetToken)}`;
            try {
                const response = await fetch('https://api.resend.com/emails', {
                    method: 'POST',
                    headers: {
                        Authorization: `Bearer ${config.resendApiKey}`,
                        'Content-Type': 'application/json',
                    },
                    body: JSON.stringify({
                        from: config.mailFrom,
                        to: [user.email],
                        subject: 'Reset your Dicey password',
                        html: `<p>We received a request to reset your Dicey password.</p><p><a href="${resetUrl}">Reset password</a></p><p>This link expires in 15 minutes. If you did not request this, you can ignore this email.</p>`,
                    }),
                    signal: AbortSignal.timeout(10_000),
                });

                if (!response.ok) {
                    console.error('Password reset email provider rejected the request:', response.status);
                }
            } catch (error) {
                console.error('Password reset email delivery failed:', error);
            }

            return {
                message: 'If an active account exists with that email, a password reset link has been dispatched.',
            };
        }

        return {
            message: 'If an active account exists with that email, a password reset link has been dispatched.',
            resetToken,
        };
    }

    public async resetPassword(input: ResetPasswordInput): Promise<{ message: string }> {
        const userId = await verifyAndConsumePasswordResetToken(input.token);

        const user = await User.findById(userId);
        if (!user) {
            throw new NotFoundError('User not found');
        }

        user.password = input.newPassword;
        await user.save();

        // Terminate all sessions upon password reset
        await revokeAllUserSessions(userId);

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

        return user.toJSON() as unknown as IUserResponse;
    }
}

export const authService = new AuthService();
export default authService;
