import express from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import { config } from './config/index.js';
import { authRouter } from './modules/auth/index.js';
import { friendsRouter } from './modules/friends/index.js';
import { matchRouter } from './modules/matches/index.js';
import { realtimeTicketRouter } from './modules/realtime/index.js';
import { roomRouter } from './modules/rooms/index.js';
import {
    errorHandler,
    notFoundHandler,
    originGuard,
    requestLogger,
    securityHeaders,
} from './shared/middlewares/index.js';
import healthRouter from './shared/routes/health.routes.js';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', config.trustProxy);

app.use(securityHeaders);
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
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Client-Type'],
}));

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use(cookieParser());
app.use(requestLogger);
app.use(originGuard);

app.use(healthRouter);
app.use('/api/v1/auth', authRouter);
app.use('/api/v1/friends', friendsRouter);
app.use('/api/v1/rooms', roomRouter);
app.use('/api/v1/matches', matchRouter);
app.use('/api/v1/realtime', realtimeTicketRouter);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
