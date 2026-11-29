import { createHash } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { Socket } from 'node:net';
import User from '../auth/auth.model.js';
import {
    getCachedUserAuthStatus,
    setCachedUserAuthStatus,
    type IUserAuthStatus,
} from '../auth/utils/redis-token.util.js';
import { redisClient } from '../../config/redis.js';
import type { WebSocketPeer } from './websocket.peer.js';

export interface AuthenticatedTicket {
    userId: string;
    authVersion: number;
}

export const writeHttpError = (socket: Socket, status: number, message: string): void => {
    if (socket.destroyed) return;
    socket.write(
        `HTTP/1.1 ${status} ${message}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`,
    );
    socket.destroy();
};

export const isPeerSessionValid = async (peer: WebSocketPeer): Promise<boolean> => {
    if (peer.authVersion === null) {
        peer.close(1008, 'Session revoked');
        return false;
    }
    try {
        let userStatus: IUserAuthStatus | null = await getCachedUserAuthStatus(peer.userId);
        if (!userStatus) {
            const user = await User.findById(peer.userId).select(
                '+passwordChangedAt +isActive +isVerified +authVersion',
            );
            if (!user) {
                peer.close(1008, 'Session revoked');
                return false;
            }
            userStatus = {
                isActive: user.isActive,
                isVerified: user.isVerified,
                authVersion: user.authVersion ?? 0,
                passwordChangedAt: user.passwordChangedAt
                    ? Math.floor(user.passwordChangedAt.getTime() / 1000)
                    : null,
            };
            await setCachedUserAuthStatus(peer.userId, userStatus);
        }
        if (
            !userStatus.isActive ||
            !userStatus.isVerified ||
            (userStatus.authVersion ?? 0) !== peer.authVersion
        ) {
            peer.close(1008, 'Session revoked');
            return false;
        }
        return true;
    } catch {
        // If DB/Redis check fails transiently, fail closed when peer has bound authVersion
        peer.close(1011, 'Authentication check unavailable');
        return false;
    }
};

export const authenticateUpgrade = async (
    request: IncomingMessage,
): Promise<AuthenticatedTicket | null> => {
    const requestUrl = new URL(
        request.url ?? '/',
        `http://${request.headers.host ?? 'localhost'}`,
    );
    const ticket = requestUrl.searchParams.get('ticket');
    if (!ticket || ticket.length > 256) return null;
    const ticketHash = createHash('sha256').update(ticket).digest('hex');
    const raw = await redisClient.getDel(`realtime:ticket:${ticketHash}`);
    if (!raw || !raw.startsWith('{')) return null;
    try {
        const parsed = JSON.parse(raw) as { userId?: unknown; authVersion?: unknown };
        if (
            typeof parsed.userId === 'string' &&
            parsed.userId.length > 0 &&
            typeof parsed.authVersion === 'number' &&
            Number.isFinite(parsed.authVersion)
        ) {
            return {
                userId: parsed.userId,
                authVersion: parsed.authVersion,
            };
        }
        return null;
    } catch {
        return null;
    }
};
