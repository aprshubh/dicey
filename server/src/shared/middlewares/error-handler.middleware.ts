import type { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { GameRuleError } from '../../modules/game/game.engine.js';
import { AppError } from '../errors/index.js';

export const notFoundHandler = (req: Request, res: Response): void => {
    res.status(404).json({
        success: false,
        message: `Route not found: ${req.method} ${req.originalUrl}`,
    });
};

export const errorHandler = (
    err: unknown,
    _req: Request,
    res: Response,
    _next: NextFunction,
): void => {
    if (err instanceof GameRuleError) {
        const statusCode = err.code === 'INVALID_DICE' ? 400 : 409;
        res.status(statusCode).json({
            success: false,
            message: err.message,
            code: err.code,
            requestId: res.getHeader('X-Request-Id'),
        });
        return;
    }

    if (err instanceof ZodError) {
        const message =
            err.issues
                .map((issue) =>
                    issue.path.length > 0
                        ? `${issue.path.map(String).join('.')}: ${issue.message}`
                        : issue.message,
                )
                .join('; ') || 'Invalid request data';
        res.status(400).json({
            success: false,
            message,
            code: 'VALIDATION_ERROR',
            requestId: res.getHeader('X-Request-Id'),
            errors: err.issues,
        });
        return;
    }

    if (err instanceof AppError) {
        res.status(err.statusCode).json({
            success: false,
            message: err.message,
            code: err.code,
            requestId: res.getHeader('X-Request-Id'),
            errors: (err as unknown as { errors?: unknown }).errors,
        });
        return;
    }

    if (err && typeof err === 'object' && 'code' in err && (err as { code: number }).code === 11000) {
        const keyValue = (err as { keyValue?: Record<string, string> }).keyValue;
        const field = keyValue ? Object.keys(keyValue)[0] : 'field';
        res.status(409).json({
            success: false,
            message: `A record with this ${field} already exists`,
            code: 'DUPLICATE_KEY',
        });
        return;
    }

    console.error('Unhandled server error:', err);
    res.status(500).json({
        success: false,
        message: 'Internal server error occurred',
        code: 'INTERNAL_SERVER_ERROR',
        requestId: res.getHeader('X-Request-Id'),
    });
};
