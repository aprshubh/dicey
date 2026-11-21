import express, { type Request, type Response, type NextFunction } from 'express';
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import mongoose from 'mongoose';
import { authRouter, AppError } from '../auth/index.js';
import { redisClient } from '../config/redis.js';
import config from '../config/config.js';
import { GameRuleError } from '../game/game.engine.js';
import roomRouter from '../rooms/room.routes.js';
import realtimeTicketRouter from '../realtime/ticket.routes.js';
import matchRouter from '../matches/match.routes.js';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', config.trustProxy);

app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
});

app.use(cors({
    origin: (origin, callback) => {
        if (!origin || config.allowedOrigins.includes(origin)) {
            callback(null, true);
            return;
        }
        callback(null, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
}));

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use(cookieParser());

app.use((req: Request, res: Response, next: NextFunction) => {
    const requestId = randomUUID();
    const startedAt = performance.now();
    res.setHeader('X-Request-Id', requestId);

    res.on('finish', () => {
        console.log(JSON.stringify({
            level: 'info',
            event: 'http_request',
            requestId,
            method: req.method,
            path: req.path,
            statusCode: res.statusCode,
            durationMs: Math.round((performance.now() - startedAt) * 100) / 100,
        }));
    });
    next();
});

// Reject cross-site state-changing browser requests to protect cookie-authenticated routes.
const stateChangingMethods = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
app.use((req: Request, res: Response, next: NextFunction) => {
    if (!stateChangingMethods.has(req.method)) {
        next();
        return;
    }

    const origin = req.get('origin');
    const fetchSite = req.get('sec-fetch-site');
    const originIsTrusted = origin
        ? config.allowedOrigins.includes(origin)
        : fetchSite !== 'cross-site';
    if (!originIsTrusted) {
        res.status(403).json({
            success: false,
            message: 'Request origin is not allowed',
            code: 'ORIGIN_NOT_ALLOWED',
        });
        return;
    }
    next();
});

app.get('/health', (_req: Request, res: Response) => {
    res.status(200).json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.get('/readyz', (_req: Request, res: Response) => {
    const mongoReady = mongoose.connection.readyState === 1;
    const redisReady = redisClient.isReady;
    const ready = mongoReady && redisReady;
    res.status(ready ? 200 : 503).json({
        status: ready ? 'ready' : 'not_ready',
        dependencies: { mongodb: mongoReady, redis: redisReady },
        timestamp: new Date().toISOString(),
    });
});

app.use('/api/v1/auth', authRouter);
app.use('/api/v1/rooms', roomRouter);
app.use('/api/v1/matches', matchRouter);
app.use('/api/v1/realtime', realtimeTicketRouter);

app.use((req: Request, res: Response) => {
    res.status(404).json({
        success: false,
        message: `Route not found: ${req.method} ${req.originalUrl}`,
    });
});

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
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
});

export default app;
