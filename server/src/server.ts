import { createServer } from 'node:http';
import app from './app/app.js';
import connectDB from './config/db.js';
import config from './config/config.js';
import connectRedis from './config/redis.js';

const server = createServer(app);

const startServer = async (): Promise<void> => {
    await Promise.all([connectDB(config.mongoUri), connectRedis()]);

    server.listen(config.port, config.host, () => {
        console.log(`Server is running on ${config.host}:${config.port}`);
    });
};

void startServer().catch((error: unknown) => {
    console.error('Failed to start server:', error);
    process.exitCode = 1;
});