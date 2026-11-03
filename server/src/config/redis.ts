import { createClient } from 'redis';
import config from './config.js';

const redisClient = createClient({
    url: config.redisUrl,
    socket: {
        connectTimeout: 10_000,
        reconnectStrategy: (retries) => Math.min(retries * 250, 3_000),
    },
});

redisClient.on('error', (error) => {
    console.error('Redis client error:', error.message);
});

redisClient.on('reconnecting', () => {
    console.warn('Redis reconnecting');
});

const connectRedis = async (): Promise<void> => {
    if (redisClient.isOpen) return;
    await redisClient.connect();
    console.log('Redis connected');
};

export { redisClient };
export default connectRedis;
