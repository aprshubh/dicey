const requiredEnv = (name: string): string => {
    const value = process.env[name]?.trim();
    if (!value) throw new Error(`Missing required environment variable: ${name}`);
    return value;
};

const port = Number(requiredEnv('PORT'));
if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535');
}

const nodeEnv = process.env.NODE_ENV || 'development';
const isProduction = nodeEnv === 'production';
const rawRedisUrl = isProduction
    ? requiredEnv('REDIS_URL')
    : (process.env.REDIS_URL || 'redis://127.0.0.1:6379');
const redisUrl = rawRedisUrl.replace(/^redis-cli\s+-u\s+/, '').trim();
const allowedOrigins = (process.env.CLIENT_URL || (isProduction ? '' : 'http://localhost:5173'))
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

const parseTrustProxy = (raw?: string): boolean | number | string => {
    const trimmed = raw?.trim();
    if (!trimmed || trimmed === '0' || trimmed.toLowerCase() === 'false') return false;
    if (trimmed.toLowerCase() === 'true') return true;
    const asInt = Number(trimmed);
    if (Number.isInteger(asInt) && asInt > 0) return asInt;
    return trimmed;
};

export const parseDurationSeconds = (raw: string, fallbackSeconds: number): number => {
    const trimmed = raw.trim();
    if (/^\d+$/.test(trimmed)) {
        const seconds = Number(trimmed);
        return seconds > 0 ? seconds : fallbackSeconds;
    }
    const match = /^(\d+)\s*([smhd])$/i.exec(trimmed);
    if (!match) return fallbackSeconds;
    const amount = Number(match[1]);
    if (amount <= 0) return fallbackSeconds;
    const unit = match[2].toLowerCase();
    const multiplier = unit === 's' ? 1 : unit === 'm' ? 60 : unit === 'h' ? 3600 : 86400;
    return amount * multiplier;
};

const accessTokenExpiry = process.env.ACCESS_TOKEN_EXPIRY || '15m';
const accessTokenExpirySeconds = parseDurationSeconds(accessTokenExpiry, 15 * 60);
const refreshTokenExpiry = process.env.REFRESH_TOKEN_EXPIRY || '7d';
const explicitRefreshSeconds = process.env.REFRESH_TOKEN_EXPIRY_SECONDS
    ? Number(process.env.REFRESH_TOKEN_EXPIRY_SECONDS)
    : Number.NaN;
const refreshTokenExpirySeconds =
    Number.isFinite(explicitRefreshSeconds) && explicitRefreshSeconds > 0
        ? explicitRefreshSeconds
        : parseDurationSeconds(refreshTokenExpiry, 7 * 24 * 60 * 60);

const config = {
    port,
    host: requiredEnv('HOST'),
    mongoUri: requiredEnv('MONGO_URI'),
    redisUrl,
    accessTokenSecret: requiredEnv('ACCESS_TOKEN_SECRET'),
    refreshTokenSecret: requiredEnv('REFRESH_TOKEN_SECRET'),
    accessTokenExpiry,
    accessTokenExpirySeconds,
    refreshTokenExpiry,
    refreshTokenExpirySeconds,
    nodeEnv,
    isProduction,
    allowedOrigins,
    trustProxy: parseTrustProxy(process.env.TRUST_PROXY),
    resendApiKey: isProduction ? requiredEnv('RESEND_API_KEY') : process.env.RESEND_API_KEY,
    mailFrom: isProduction ? requiredEnv('MAIL_FROM') : process.env.MAIL_FROM,
    appUrl: isProduction ? requiredEnv('APP_URL') : process.env.APP_URL,
};

if (config.accessTokenSecret.length < 32 || config.refreshTokenSecret.length < 32) {
    throw new Error('ACCESS_TOKEN_SECRET and REFRESH_TOKEN_SECRET must each be at least 32 characters');
}
if (config.accessTokenSecret === config.refreshTokenSecret) {
    throw new Error('ACCESS_TOKEN_SECRET and REFRESH_TOKEN_SECRET must be different');
}
if (isProduction && allowedOrigins.length === 0) {
    throw new Error('CLIENT_URL must contain at least one trusted frontend origin in production');
}
if (isProduction) {
    for (const origin of allowedOrigins) {
        let parsedOrigin: URL;
        try {
            parsedOrigin = new URL(origin);
        } catch {
            throw new Error(`Invalid CLIENT_URL origin: ${origin}`);
        }
        if (parsedOrigin.protocol !== 'https:' || parsedOrigin.origin !== origin) {
            throw new Error('Every CLIENT_URL entry must be an exact HTTPS origin without a path or trailing slash');
        }
    }

    let parsedAppUrl: URL;
    try {
        parsedAppUrl = new URL(config.appUrl!);
    } catch {
        throw new Error('APP_URL must be a valid HTTPS URL');
    }
    if (parsedAppUrl.protocol !== 'https:') {
        throw new Error('APP_URL must use HTTPS in production');
    }
}

export default config;
