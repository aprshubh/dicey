import type { Request, Response, NextFunction, CookieOptions } from 'express';
import config from '../config/config.js';
import authService, { type RequestMetadata } from './auth.service.js';
import { UnauthorizedError } from './auth.errors.js';
import type { ITokenPair } from './auth.types.js';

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

            setAuthCookies(res, tokens);

            res.status(200).json({
                success: true,
                message: 'Logged in successfully',
                data: {
                    user,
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

            setAuthCookies(res, tokens);

            res.status(200).json({
                success: true,
                message: 'Token pair refreshed successfully',
            });
        } catch (error) {
            clearAuthCookies(res);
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

            setAuthCookies(res, tokens);

            res.status(200).json({
                success: true,
                message: 'Password changed successfully',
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
}

export const authController = new AuthController();
export default authController;
