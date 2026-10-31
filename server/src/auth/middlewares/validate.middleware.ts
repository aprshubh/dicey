import type { Request, Response, NextFunction } from 'express';
import { type ZodType, ZodError } from 'zod';
import { BadRequestError } from '../auth.errors.js';

export const validate = (schema: ZodType) => {
    return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
        try {
            const parsed = await schema.parseAsync({
                body: req.body,
                query: req.query,
                params: req.params,
            }) as { body?: unknown; query?: unknown; params?: unknown };

            if (parsed.body !== undefined) {
                req.body = parsed.body;
            }
            if (parsed.query !== undefined) {
                req.query = parsed.query as Request['query'];
            }
            if (parsed.params !== undefined) {
                req.params = parsed.params as Request['params'];
            }

            next();
        } catch (error) {
            if (error instanceof ZodError) {
                const formattedErrors = error.issues.map((issue) => ({
                    field: issue.path.slice(1).join('.'),
                    message: issue.message,
                }));
                next(new BadRequestError('Validation error', formattedErrors));
                return;
            }
            next(error);
        }
    };
};
