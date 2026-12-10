import type { Request, Response, NextFunction, CookieOptions } from 'express';
import config from '../../config/config.js';
import authService, { type RequestMetadata } from './auth.service.js';
import { UnauthorizedError } from '../../shared/errors/index.js';
import type { ITokenPair } from './auth.types.js';
import { verifyAccessToken } from './utils/token.util.js';
import {
    isAccessTokenBlacklisted,
    getCachedUserAuthStatus,
    setCachedUserAuthStatus,
    type IUserAuthStatus,
} from './utils/redis-token.util.js';
import User from './auth.model.js';

export const getCookieOptions = (maxAgeMs: number, isProd = config.isProduction): CookieOptions => ({
    httpOnly: true,
    secure: isProd,
    sameSite: 'lax',
    path: '/',
    maxAge: maxAgeMs,
});

const setAuthCookies = (res: Response, tokens: ITokenPair): void => {
    // Access token cookie matches configured accessTokenExpirySeconds
    res.cookie('accessToken', tokens.accessToken, getCookieOptions(config.accessTokenExpirySeconds * 1000));
    // 7 days refresh token cookie
    res.cookie(
        'refreshToken',
        tokens.refreshToken,
        getCookieOptions(config.refreshTokenExpirySeconds * 1000)
    );
};

const clearAuthCookies = (res: Response): void => {
    const clearOptions: CookieOptions = {
        httpOnly: true,
        secure: config.isProduction,
        sameSite: 'lax',
        path: '/',
    };
    res.clearCookie('accessToken', clearOptions);
    res.clearCookie('refreshToken', clearOptions);
};

const extractMetadata = (req: Request): RequestMetadata => ({
    userAgent: req.headers['user-agent'],
    ipAddress: req.ip || req.socket.remoteAddress,
});

export const isMobileClient = (req: Request): boolean => {
    const header = req.headers['x-client-type'];
    return typeof header === 'string' && header.trim().toLowerCase() === 'mobile';
};

export class AuthController {
    public register = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        try {
            const { user, emailSent, verificationToken } = await authService.register(req.body);

            res.status(201).json({
                success: true,
                message: emailSent
                    ? 'Account registered. Please verify your email with the 6-digit code.'
                    : 'Account registered. If you did not receive the verification email, please use Resend Code.',
                data: {
                    user,
                    emailSent,
                    ...(!config.isProduction && verificationToken ? { verificationToken } : {}),
                },
            });
        } catch (error) {
            next(error);
        }
    };

    public verifyEmail = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        try {
            const result = await authService.verifyEmail(req.body.token, req.body.email);
            res.status(200).json({ success: true, message: result.message });
        } catch (error) {
            next(error);
        }
    };

    public resendVerification = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        try {
            const result = await authService.resendVerification(req.body.email);
            res.status(200).json({
                success: true,
                message: result.message,
                ...(!config.isProduction && result.verificationToken
                    ? { data: { verificationToken: result.verificationToken } }
                    : {}),
            });
        } catch (error) {
            next(error);
        }
    };

    public login = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        try {
            const metadata = extractMetadata(req);
            const { user, tokens } = await authService.login(req.body, metadata);

            const mobile = isMobileClient(req);
            if (mobile) {
                res.setHeader('Cache-Control', 'no-store');
            } else {
                setAuthCookies(res, tokens);
            }

            res.status(200).json({
                success: true,
                message: 'Logged in successfully',
                data: {
                    user,
                    ...(mobile
                        ? { accessToken: tokens.accessToken, refreshToken: tokens.refreshToken }
                        : {}),
                },
            });
        } catch (error) {
            next(error);
        }
    };

    public refreshToken = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        try {
            const refreshToken =
                req.cookies?.refreshToken || req.body?.refreshToken;

            if (!refreshToken) {
                throw new UnauthorizedError(
                    'Refresh token missing. Please sign in.',
                    'REFRESH_TOKEN_MISSING'
                );
            }

            const metadata = extractMetadata(req);
            const { tokens } = await authService.refreshTokens(refreshToken, metadata);

            const mobile = isMobileClient(req);
            if (mobile) {
                res.setHeader('Cache-Control', 'no-store');
            } else {
                setAuthCookies(res, tokens);
            }

            res.status(200).json({
                success: true,
                message: 'Token pair refreshed successfully',
                ...(mobile
                    ? { data: { accessToken: tokens.accessToken, refreshToken: tokens.refreshToken } }
                    : {}),
            });
        } catch (error) {
            if (error instanceof UnauthorizedError) {
                clearAuthCookies(res);
            }
            next(error);
        }
    };

    public logout = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        try {
            const refreshToken = req.cookies?.refreshToken || req.body?.refreshToken;

            let accessToken: string | undefined;
            const authHeader = req.headers.authorization;
            if (authHeader && authHeader.startsWith('Bearer ')) {
                accessToken = authHeader.split(' ')[1];
            } else if (req.cookies?.accessToken) {
                accessToken = req.cookies.accessToken;
            }

            try {
                await authService.logout(refreshToken, accessToken);
            } finally {
                clearAuthCookies(res);
            }

            res.status(200).json({
                success: true,
                message: 'Logged out successfully',
            });
        } catch (error) {
            next(error);
        }
    };

    public logoutAll = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        try {
            const userId = req.user!.userId;
            try {
                await authService.logoutAll(userId);
            } finally {
                clearAuthCookies(res);
            }

            res.status(200).json({
                success: true,
                message: 'All active sessions have been terminated successfully',
            });
        } catch (error) {
            next(error);
        }
    };

    public changePassword = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        try {
            const userId = req.user!.userId;
            const metadata = extractMetadata(req);
            const { tokens } = await authService.changePassword(userId, req.body, metadata);

            const mobile = isMobileClient(req);
            if (mobile) {
                res.setHeader('Cache-Control', 'no-store');
            } else {
                setAuthCookies(res, tokens);
            }

            res.status(200).json({
                success: true,
                message: 'Password changed successfully',
                ...(mobile
                    ? { data: { accessToken: tokens.accessToken, refreshToken: tokens.refreshToken } }
                    : {}),
            });
        } catch (error) {
            next(error);
        }
    };

    public forgotPassword = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        try {
            const result = await authService.forgotPassword(req.body.email);

            res.status(200).json({
                success: true,
                message: result.message,
                ...(!config.isProduction && result.resetToken
                    ? { data: { resetToken: result.resetToken } }
                    : {}),
            });
        } catch (error) {
            next(error);
        }
    };

    public resetPassword = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        try {
            const result = await authService.resetPassword(req.body);
            clearAuthCookies(res);

            res.status(200).json({
                success: true,
                message: result.message,
            });
        } catch (error) {
            next(error);
        }
    };

    public getSession = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        try {
            let token: string | undefined;
            const authHeader = req.headers.authorization;
            if (authHeader && authHeader.startsWith('Bearer ')) {
                token = authHeader.split(' ')[1];
            } else if (req.cookies?.accessToken) {
                token = req.cookies.accessToken;
            }

            const hasRefreshCookie = Boolean(req.cookies?.refreshToken);

            // Anonymous visitor with no cookies: return 200 cleanly (avoids browser 401 console errors)
            if (!token && !hasRefreshCookie) {
                res.status(200).json({
                    success: true,
                    data: { authenticated: false, user: null },
                });
                return;
            }

            // If access token is missing/invalid but refresh cookie exists, let client refresh flow rotate it
            if (!token) {
                throw new UnauthorizedError('Access token missing. Please refresh session.', 'TOKEN_MISSING');
            }

            try {
                const decoded = verifyAccessToken(token);
                const isBlacklisted = await isAccessTokenBlacklisted(token);
                if (isBlacklisted) {
                    throw new UnauthorizedError('Token revoked.', 'TOKEN_REVOKED');
                }
                let userStatus: IUserAuthStatus | null = await getCachedUserAuthStatus(decoded.userId);
                if (!userStatus) {
                    const userDoc = await User.findById(decoded.userId).select('+passwordChangedAt +isActive +isVerified +authVersion');
                    if (!userDoc) {
                        throw new UnauthorizedError('User not found.', 'USER_NOT_FOUND');
                    }
                    userStatus = {
                        isActive: userDoc.isActive,
                        isVerified: userDoc.isVerified,
                        authVersion: userDoc.authVersion ?? 0,
                        passwordChangedAt: userDoc.passwordChangedAt ? Math.floor(userDoc.passwordChangedAt.getTime() / 1000) : null,
                    };
                    await setCachedUserAuthStatus(decoded.userId, userStatus);
                }

                const iat = (decoded as unknown as { iat?: number }).iat;
                const invalidStatus =
                    !userStatus.isActive ||
                    !userStatus.isVerified ||
                    (decoded.authVersion ?? 0) !== (userStatus.authVersion ?? 0) ||
                    Boolean(userStatus.passwordChangedAt && iat && userStatus.passwordChangedAt > iat);

                if (invalidStatus) {
                    throw new UnauthorizedError('Session invalid.', 'SESSION_INVALID');
                }

                const user = await authService.getProfile(decoded.userId);
                res.status(200).json({
                    success: true,
                    data: { authenticated: true, user },
                });
            } catch (err) {
                if (!(err instanceof UnauthorizedError)) {
                    throw err;
                }
                if (hasRefreshCookie) {
                    throw new UnauthorizedError('Access token expired. Please refresh session.', 'TOKEN_EXPIRED');
                }
                clearAuthCookies(res);
                res.status(200).json({
                    success: true,
                    data: { authenticated: false, user: null },
                });
            }
        } catch (error) {
            next(error);
        }
    };

    public getProfile = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        try {
            const userId = req.user!.userId;
            const user = await authService.getProfile(userId);

            res.status(200).json({
                success: true,
                data: {
                    user,
                },
            });
        } catch (error) {
            next(error);
        }
    };

    public checkUsername = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        try {
            const rawUsername = typeof req.query.username === 'string' ? req.query.username : '';
            let excludeUserId: string | undefined;
            const authHeader = req.headers.authorization;
            const token =
                authHeader && authHeader.startsWith('Bearer ')
                    ? authHeader.split(' ')[1]
                    : req.cookies?.accessToken;
            if (token) {
                try {
                    const decoded = verifyAccessToken(token);
                    excludeUserId = decoded.userId;
                } catch {
                    // Ignore invalid/expired token for public availability check
                }
            }

            const result = await authService.checkUsernameAvailability(rawUsername, excludeUserId);
            res.status(200).json({
                success: true,
                data: result,
            });
        } catch (error) {
            next(error);
        }
    };

    public updateProfile = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        try {
            const userId = req.user!.userId;
            const user = await authService.updateProfile(userId, req.body);

            res.status(200).json({
                success: true,
                message: 'Profile updated successfully',
                data: {
                    user,
                },
            });
        } catch (error) {
            next(error);
        }
    };

    public requestDeleteAccountOtp = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        try {
            const userId = req.user!.userId;
            const result = await authService.requestDeleteAccountOtp(userId);

            res.status(200).json({
                success: true,
                message: result.message,
                data: {
                    remainingToday: result.remainingToday,
                    dailyLimit: result.dailyLimit,
                    expiresInSeconds: result.expiresInSeconds,
                    cooldownSeconds: result.cooldownSeconds,
                    ...(!config.isProduction && result.deleteToken ? { deleteToken: result.deleteToken } : {}),
                },
            });
        } catch (error) {
            next(error);
        }
    };

    public confirmDeleteAccount = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        try {
            const userId = req.user!.userId;

            let accessToken: string | undefined;
            const authHeader = req.headers.authorization;
            if (authHeader && authHeader.startsWith('Bearer ')) {
                accessToken = authHeader.split(' ')[1];
            } else if (req.cookies?.accessToken) {
                accessToken = req.cookies.accessToken;
            }

            const result = await authService.confirmDeleteAccount(userId, req.body.otp, accessToken);
            clearAuthCookies(res);

            res.status(200).json({
                success: true,
                message: result.message,
            });
        } catch (error) {
            next(error);
        }
    };
}

export const authController = new AuthController();
export default authController;
