import { createClient } from 'redis';
import config from './config.js';

const redisClient = createClient({ url: config.redisUrl });

redisClient.on('error', (error) => {
    console.error('Redis client error:', error);
});

const connectRedis = async (): Promise<void> => {
    await redisClient.connect();
    console.log('Redis connected');
};

export { redisClient };
export default connectRedis;