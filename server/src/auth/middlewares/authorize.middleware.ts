import type { Request, Response, NextFunction } from 'express';
import { ForbiddenError, UnauthorizedError } from '../auth.errors.js';
import type { UserRole } from '../auth.types.js';

export const authorize = (...allowedRoles: UserRole[]) => {
    return (req: Request, _res: Response, next: NextFunction): void => {
        if (!req.user) {
            next(new UnauthorizedError('Authentication required prior to authorization'));
            return;
        }

        if (!allowedRoles.includes(req.user.role)) {
            next(new ForbiddenError('You do not have sufficient permissions to perform this action'));
            return;
        }

        next();
    };
};
