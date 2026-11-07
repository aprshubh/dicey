import type { Request, Response, NextFunction } from 'express';
import { UnauthorizedError } from '../auth.errors.js';
import { verifyAccessToken } from '../utils/token.util.js';
import { isAccessTokenBlacklisted } from '../utils/redis-token.util.js';
import User from '../auth.model.js';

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

        // Verify that the user still exists and is active
        const user = await User.findById(decoded.userId).select('+passwordChangedAt +isActive +isVerified');
        if (!user) {
            throw new UnauthorizedError('The user belonging to this token no longer exists.', 'USER_NOT_FOUND');
        }

        if (!user.isActive) {
            throw new UnauthorizedError('Your account has been deactivated.', 'ACCOUNT_DEACTIVATED');
        }
        if (!user.isVerified) {
            throw new UnauthorizedError('Please verify your email address to access this resource.', 'EMAIL_NOT_VERIFIED');
        }

        // Check if user changed password after the token was issued
        const iat = (decoded as unknown as { iat?: number }).iat;
        if (user.passwordChangedAt && iat) {
            const changedTimestamp = Math.floor(user.passwordChangedAt.getTime() / 1000);
            if (changedTimestamp > iat) {
                throw new UnauthorizedError('Password was recently changed. Please sign in again.', 'PASSWORD_CHANGED');
            }
        }

        req.user = decoded;
        next();
    } catch (error) {
        next(error);
    }
};
