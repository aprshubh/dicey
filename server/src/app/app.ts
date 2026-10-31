import express, { type Request, type Response, type NextFunction } from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import { authRouter, AppError } from '../auth/index.js';

const app = express();

// Global Middlewares
app.use(cors({
    origin: process.env.CLIENT_URL || true,
    credentials: true,
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// Health check endpoint
app.get('/health', (_req: Request, res: Response) => {
    res.status(200).json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Auth Routes (mounted on both /api/v1/auth and /api/auth)
app.use('/api/v1/auth', authRouter);
app.use('/api/auth', authRouter);

// Catch 404
app.use((req: Request, res: Response) => {
    res.status(404).json({
        success: false,
        message: `Route not found: ${req.method} ${req.originalUrl}`,
    });
});

// Centralized Global Error Handler
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AppError) {
        res.status(err.statusCode).json({
            success: false,
            message: err.message,
            code: err.code,
            errors: (err as unknown as { errors?: unknown }).errors,
        });
        return;
    }

    // Handle Mongoose duplicate key error (E11000)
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

    console.error('Unhandled Server Error:', err);

    res.status(500).json({
        success: false,
        message: 'Internal server error occurred',
        code: 'INTERNAL_SERVER_ERROR',
    });
});

export default app;
