import { createHmac } from 'node:crypto';

const TURN_CREDENTIAL_TTL_SECONDS = 60 * 60;

export interface TurnIceConfig {
    iceServers: Array<{ urls: string[]; username: string; credential: string }>;
    relayConfigured: boolean;
}

export function getTurnCredentials(userId: string, now = Date.now()) {
    const secret = process.env.TURN_SHARED_SECRET;
    const urls = (process.env.TURN_URLS ?? '').split(',').map((url) => url.trim()).filter(Boolean);
    if (!secret || !urls.length || urls.some((url) => !/^turns?:/i.test(url))) return [];
    const expiry = Math.floor(now / 1000) + TURN_CREDENTIAL_TTL_SECONDS;
    const username = `${expiry}:${userId}`;
    // The TURN REST credential format uses HMAC-SHA1 for coturn's shared-secret mode.
    const credential = createHmac('sha1', secret).update(username).digest('base64');
    return [{ urls, username, credential }];
}

export function getTurnIceConfig(userId: string, now = Date.now()): TurnIceConfig {
    const iceServers = getTurnCredentials(userId, now);
    return {
        iceServers,
        relayConfigured: iceServers.length > 0,
    };
}
