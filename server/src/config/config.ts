const requiredEnv = (name: string): string => {
    const value = process.env[name];

    if (!value) {
        throw new Error(`Missing required environment variable: ${name}`);
    }

    return value;
};

const port = Number(requiredEnv('PORT'));

if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535');
}

const rawRedisUrl = process.env.REDIS_URL || 'redis://127.0.0.1:6379';
const redisUrl = rawRedisUrl.replace(/^redis-cli\s+-u\s+/, '').trim();
const nodeEnv = process.env.NODE_ENV || 'development';

const config = {
    port,
    host: requiredEnv('HOST'),
    mongoUri: requiredEnv('MONGO_URI'),
    redisUrl,
    accessTokenSecret: requiredEnv('ACCESS_TOKEN_SECRET'),
    refreshTokenSecret: requiredEnv('REFRESH_TOKEN_SECRET'),
    accessTokenExpiry: process.env.ACCESS_TOKEN_EXPIRY || '15m',
    refreshTokenExpiry: process.env.REFRESH_TOKEN_EXPIRY || '7d',
    refreshTokenExpirySeconds: Number(process.env.REFRESH_TOKEN_EXPIRY_SECONDS) || 7 * 24 * 60 * 60,
    nodeEnv,
    isProduction: nodeEnv === 'production',
};

export default config;
