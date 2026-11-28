import type { Request } from 'express';
import type { Document, Types } from 'mongoose';

export type UserRole = 'user' | 'admin' | 'moderator';

export interface IUser {
    _id: Types.ObjectId;
    name: string;
    username?: string;
    email: string;
    password?: string;
    role: UserRole;
    isActive: boolean;
    isVerified: boolean;
    authVersion: number;
    lastLogin?: Date;
    passwordChangedAt?: Date;
    createdAt: Date;
    updatedAt: Date;
    comparePassword(candidatePassword: string): Promise<boolean>;
}

export type IUserDocument = IUser & Document<Types.ObjectId>;

export interface IUserResponse {
    id: string;
    name: string;
    username?: string;
    email: string;
    role: UserRole;
    isActive: boolean;
    isVerified: boolean;
    authVersion: number;
    lastLogin?: Date;
    createdAt: Date;
    updatedAt: Date;
}

export interface IJwtPayload {
    userId: string;
    email: string;
    role: UserRole;
    authVersion?: number;
    jti?: string;
}

export interface ITokenPair {
    accessToken: string;
    refreshToken: string;
    expiresIn: string;
}

export interface IRefreshTokenSession {
    userId: string;
    tokenId: string;
    userAgent?: string;
    ipAddress?: string;
    createdAt: string;
}

export interface AuthenticatedRequest extends Request {
    user?: IJwtPayload;
}

declare module 'express-serve-static-core' {
    interface Request {
        user?: IJwtPayload;
    }
}
