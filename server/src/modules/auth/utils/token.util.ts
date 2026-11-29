import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import config from '../../../config/config.js';
import { UnauthorizedError } from '../../../shared/errors/index.js';
import type { IJwtPayload, ITokenPair } from '../auth.types.js';

export const generateTokenId = (): string => randomUUID();

export const generateAccessToken = (payload: Omit<IJwtPayload, 'jti'>): string => {
    return jwt.sign({ ...payload, jti: randomUUID() }, config.accessTokenSecret, {
        algorithm: 'HS256',
        expiresIn: config.accessTokenExpiry as jwt.SignOptions['expiresIn'],
    });
};

export const generateRefreshToken = (payload: Omit<IJwtPayload, 'jti'>, tokenId: string): string => {
    return jwt.sign(
        { ...payload, jti: tokenId },
        config.refreshTokenSecret,
        {
            algorithm: 'HS256',
            expiresIn: config.refreshTokenExpiry as jwt.SignOptions['expiresIn'],
        }
    );
};

export const generateTokenPair = (payload: Omit<IJwtPayload, 'jti'>, tokenId: string): ITokenPair => {
    const accessToken = generateAccessToken(payload);
    const refreshToken = generateRefreshToken(payload, tokenId);

    return {
        accessToken,
        refreshToken,
        expiresIn: config.accessTokenExpiry,
    };
};

export const verifyAccessToken = (token: string): IJwtPayload => {
    try {
        const decoded = jwt.verify(token, config.accessTokenSecret, {
            algorithms: ['HS256'],
        }) as IJwtPayload;
        return decoded;
    } catch (error) {
        if (error instanceof jwt.TokenExpiredError) {
            throw new UnauthorizedError('Access token has expired', 'TOKEN_EXPIRED');
        }
        if (error instanceof jwt.JsonWebTokenError) {
            throw new UnauthorizedError('Invalid access token', 'TOKEN_INVALID');
        }
        throw new UnauthorizedError('Token verification failed', 'TOKEN_ERROR');
    }
};

export const verifyRefreshToken = (token: string): IJwtPayload & { jti: string } => {
    try {
        const decoded = jwt.verify(token, config.refreshTokenSecret, {
            algorithms: ['HS256'],
        }) as IJwtPayload & { jti: string };
        if (!decoded.jti) {
            throw new UnauthorizedError('Malformed refresh token', 'TOKEN_MALFORMED');
        }
        return decoded;
    } catch (error) {
        if (error instanceof jwt.TokenExpiredError) {
            throw new UnauthorizedError('Refresh token has expired', 'REFRESH_TOKEN_EXPIRED');
        }
        if (error instanceof jwt.JsonWebTokenError) {
            throw new UnauthorizedError('Invalid refresh token', 'REFRESH_TOKEN_INVALID');
        }
        if (error instanceof UnauthorizedError) {
            throw error;
        }
        throw new UnauthorizedError('Refresh token verification failed', 'REFRESH_TOKEN_ERROR');
    }
};
