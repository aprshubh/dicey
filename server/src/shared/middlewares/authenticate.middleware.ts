import type { Request, Response, NextFunction } from 'express';
import { UnauthorizedError } from '../errors/index.js';
import { verifyAccessToken } from '../../modules/auth/utils/token.util.js';
import {
    isAccessTokenBlacklisted,
    getCachedUserAuthStatus,
    setCachedUserAuthStatus,
    type IUserAuthStatus,
} from '../../modules/auth/utils/redis-token.util.js';
import User from '../../modules/auth/auth.model.js';

export const authenticate = async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
        let token: string | undefined;

        const authHeader = req.headers.authorization;
        if (authHeader && authHeader.startsWith('Bearer ')) {
            token = authHeader.split(' ')[1];
        } else if (req.cookies && req.cookies.accessToken) {
            token = req.cookies.accessToken;
        }

        if (!token) {
            throw new UnauthorizedError('Authentication token missing. Please sign in.', 'TOKEN_MISSING');
        }

        const isBlacklisted = await isAccessTokenBlacklisted(token);
        if (isBlacklisted) {
            throw new UnauthorizedError('Token has been revoked. Please sign in again.', 'TOKEN_REVOKED');
        }

        const decoded = verifyAccessToken(token);

        // Fetch user status from Redis cache first to avoid high-volume DB queries
        let userStatus: IUserAuthStatus | null = await getCachedUserAuthStatus(decoded.userId);
        if (!userStatus) {
            const user = await User.findById(decoded.userId).select('+passwordChangedAt +isActive +isVerified +authVersion');
            if (!user) {
                throw new UnauthorizedError('The user belonging to this token no longer exists.', 'USER_NOT_FOUND');
            }

            userStatus = {
                isActive: user.isActive,
                isVerified: user.isVerified,
                authVersion: user.authVersion ?? 0,
                passwordChangedAt: user.passwordChangedAt ? Math.floor(user.passwordChangedAt.getTime() / 1000) : null,
            };
            await setCachedUserAuthStatus(decoded.userId, userStatus);
        }

        if (!userStatus.isActive) {
            throw new UnauthorizedError('Your account has been deactivated.', 'ACCOUNT_DEACTIVATED');
        }
        if (!userStatus.isVerified) {
            throw new UnauthorizedError('Please verify your email address to access this resource.', 'EMAIL_NOT_VERIFIED');
        }
        if ((decoded.authVersion ?? 0) !== (userStatus.authVersion ?? 0)) {
            throw new UnauthorizedError('Session has been revoked. Please sign in again.', 'SESSION_REVOKED');
        }

        // Check if user changed password after the token was issued
        const iat = (decoded as unknown as { iat?: number }).iat;
        if (userStatus.passwordChangedAt && iat) {
            if (userStatus.passwordChangedAt > iat) {
                throw new UnauthorizedError('Password was recently changed. Please sign in again.', 'PASSWORD_CHANGED');
            }
        }

        req.user = decoded;
        next();
    } catch (error) {
        next(error);
    }
};
