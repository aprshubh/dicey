import { createServer } from 'node:http';
import mongoose from 'mongoose';
import app from './app/app.js';
import connectDB from './config/db.js';
import config from './config/config.js';
import connectRedis, { redisClient } from './config/redis.js';
import { createGameGateway } from './game/game.gateway.js';

const server = createServer(app);
let gateway: Awaited<ReturnType<typeof createGameGateway>> | undefined;
let shuttingDown = false;

const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`Received ${signal}; shutting down gracefully`);

    const forceExit = setTimeout(() => {
        console.error('Graceful shutdown timed out');
        process.exit(1);
    }, 15_000);
    forceExit.unref();

    if (gateway) {
        await gateway.close();
    } else if (server.listening) {
        await new Promise<void>((resolve) => server.close(() => resolve()));
    }

    await Promise.allSettled([
        mongoose.disconnect(),
        redisClient.isOpen ? redisClient.quit() : Promise.resolve(),
    ]);
    clearTimeout(forceExit);
    process.exit(0);
};

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));

const startServer = async (): Promise<void> => {
    await Promise.all([connectDB(config.mongoUri), connectRedis()]);
    gateway = await createGameGateway(server);
    await new Promise<void>((resolve, reject) => {
        server.once('error', reject);
        server.listen(config.port, config.host, () => {
            server.off('error', reject);
            resolve();
        });
    });
    console.log(`Server listening on ${config.host}:${config.port}`);
    console.log('Socket.IO game gateway ready at /socket.io');
};

void startServer().catch(async (error: unknown) => {
    console.error('Failed to start server:', error);
    await Promise.allSettled([
        gateway?.close() ?? Promise.resolve(),
        mongoose.disconnect(),
        redisClient.isOpen ? redisClient.quit() : Promise.resolve(),
    ]);
    process.exit(1);
});
