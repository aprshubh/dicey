import { randomUUID } from 'node:crypto';
import { redisClient } from '../../config/redis.js';
import roomService, { roomChatKey } from '../rooms/room.service.js';
import { isPeerSessionValid } from './websocket.auth.js';
import type { JsonMessage, WebSocketPeer } from './websocket.peer.js';

export const connectionsByRoom = new Map<string, Set<WebSocketPeer>>();
export const connectionsByUser = new Map<string, Set<WebSocketPeer>>();

export interface RoomChatMessage {
    id: string;
    roomId: string;
    senderId: string;
    senderName: string;
    senderColor: string;
    text: string;
    createdAt: string;
}

const MAX_CHAT_LENGTH = 200;
const MAX_CHAT_HISTORY = 50;
const CHAT_RATE_WINDOW_MS = 5_000;
const CHAT_RATE_MAX_MESSAGES = 5;
const CHAT_TTL_SECONDS = 24 * 60 * 60;
const chatRateByPeer = new WeakMap<WebSocketPeer, number[]>();

const isChatRateLimited = (peer: WebSocketPeer): boolean => {
    const now = Date.now();
    const recent = (chatRateByPeer.get(peer) ?? []).filter(
        (timestamp) => now - timestamp < CHAT_RATE_WINDOW_MS,
    );
    if (recent.length >= CHAT_RATE_MAX_MESSAGES) {
        chatRateByPeer.set(peer, recent);
        return true;
    }
    recent.push(now);
    chatRateByPeer.set(peer, recent);
    return false;
};

const loadRoomChatHistory = async (roomId: string): Promise<RoomChatMessage[]> => {
    try {
        const items = await redisClient.lRange(roomChatKey(roomId), 0, MAX_CHAT_HISTORY - 1);
        const parsed: RoomChatMessage[] = [];
        for (const item of items) {
            try {
                const msg = JSON.parse(item) as RoomChatMessage;
                if (msg && typeof msg.id === 'string' && typeof msg.text === 'string') {
                    parsed.push(msg);
                }
            } catch {
                // ignore malformed entry
            }
        }
        return parsed;
    } catch (error) {
        console.error('Room chat history load failed:', error);
        return [];
    }
};

export const sendError = (peer: WebSocketPeer, code: string, message: string): void => {
    peer.send({ type: 'error', code, message });
};

export const handleClientMessage = async (peer: WebSocketPeer, raw: string): Promise<void> => {
    let message: JsonMessage;
    try {
        message = JSON.parse(raw) as JsonMessage;
    } catch {
        sendError(peer, 'INVALID_MESSAGE', 'Message must be valid JSON.');
        return;
    }

    if (message.type === 'ping') {
        if (!(await isPeerSessionValid(peer))) return;
        await Promise.all(
            [...peer.rooms].map((roomId) =>
                redisClient.expire('dicey:presence:' + roomId + ':' + peer.userId, 90),
            ),
        );
        peer.send({ type: 'pong', timestamp: Date.now() });
        return;
    }

    if (message.type === 'room:subscribe') {
        if (!(await isPeerSessionValid(peer))) return;
        const roomId = typeof message.roomId === 'string' ? message.roomId : '';
        if (!roomId || roomId.length > 64) {
            sendError(peer, 'INVALID_ROOM', 'A valid roomId is required.');
            return;
        }
        if (!peer.rooms.has(roomId) && peer.rooms.size >= 10) {
            sendError(
                peer,
                'ROOM_SUBSCRIPTION_LIMIT',
                'A connection can subscribe to at most 10 rooms.',
            );
            return;
        }

        try {
            await roomService.getRoomForMember(roomId, peer.userId);
        } catch {
            sendError(peer, 'ROOM_ACCESS_DENIED', 'You are not a member of this room.');
            return;
        }
        if (peer.isClosed) return;

        // Register in local room set BEFORE reading the final snapshot so no concurrent broadcast is missed
        let peers = connectionsByRoom.get(roomId);
        if (!peers) {
            peers = new Set<WebSocketPeer>();
            connectionsByRoom.set(roomId, peers);
        }
        peers.add(peer);
        peer.rooms.add(roomId);

        const presenceKey = 'dicey:presence:' + roomId + ':' + peer.userId;
        await redisClient.sAdd(presenceKey, peer.connectionId);
        await redisClient.expire(presenceKey, 90);

        if (peer.isClosed) {
            peers.delete(peer);
            if (peers.size === 0) connectionsByRoom.delete(roomId);
            peer.rooms.delete(roomId);
            void redisClient.sRem(presenceKey, peer.connectionId).catch((error: unknown) => {
                console.error('Closed-peer presence cleanup failed:', error);
            });
            return;
        }

        let room;
        try {
            room = await roomService.getRoomForMember(roomId, peer.userId);
        } catch {
            peers.delete(peer);
            if (peers.size === 0) connectionsByRoom.delete(roomId);
            peer.rooms.delete(roomId);
            sendError(peer, 'ROOM_ACCESS_DENIED', 'You are not a member of this room.');
            return;
        }
        if (peer.isClosed) return;

        peer.send({ type: 'room:subscribed', roomId });
        peer.send({ type: 'room:snapshot', room, serverTime: new Date().toISOString() });
        if (room.status !== 'finished') {
            const history = await loadRoomChatHistory(roomId);
            if (!peer.isClosed) {
                peer.send({ type: 'room:chat-history', roomId, messages: history });
            }
        }
        try {
            await redisClient.publish(
                'dicey:realtime',
                JSON.stringify({
                    type: 'room:presence',
                    roomId,
                    userId: peer.userId,
                    status: 'online',
                }),
            );
        } catch (error) {
            console.error('Room presence subscribe broadcast failed:', error);
        }
        return;
    }

    if (message.type === 'room:unsubscribe') {
        const roomId = typeof message.roomId === 'string' ? message.roomId : '';
        peer.rooms.delete(roomId);
        const peers = connectionsByRoom.get(roomId);
        peers?.delete(peer);
        if (peers?.size === 0) connectionsByRoom.delete(roomId);
        try {
            const presenceKey = 'dicey:presence:' + roomId + ':' + peer.userId;
            await redisClient.sRem(presenceKey, peer.connectionId);
            if ((await redisClient.sCard(presenceKey)) === 0) {
                await redisClient.del(presenceKey);
                await redisClient.publish(
                    'dicey:realtime',
                    JSON.stringify({
                        type: 'room:presence',
                        roomId,
                        userId: peer.userId,
                        status: 'offline',
                    }),
                );
            }
        } catch (error) {
            console.error('Room presence unsubscribe cleanup failed:', error);
        }
        peer.send({ type: 'room:unsubscribed', roomId });
        return;
    }

    if (message.type === 'room:chat') {
        if (!(await isPeerSessionValid(peer))) return;
        const roomId = typeof message.roomId === 'string' ? message.roomId : '';
        if (!roomId || !peer.rooms.has(roomId)) {
            sendError(peer, 'ROOM_NOT_SUBSCRIBED', 'Subscribe to the room before sending chat messages.');
            return;
        }

        const rawText = typeof message.text === 'string' ? message.text : '';
        const text = rawText.replace(/\s+/g, ' ').trim();
        if (!text) {
            sendError(peer, 'INVALID_CHAT_MESSAGE', 'Chat message cannot be empty.');
            return;
        }
        if (text.length > MAX_CHAT_LENGTH) {
            sendError(peer, 'CHAT_MESSAGE_TOO_LONG', `Chat message must be ${MAX_CHAT_LENGTH} characters or fewer.`);
            return;
        }
        if (isChatRateLimited(peer)) {
            sendError(peer, 'CHAT_RATE_LIMITED', 'You are sending messages too quickly. Please wait a moment.');
            return;
        }

        let room;
        try {
            room = await roomService.getRoomForMember(roomId, peer.userId);
        } catch {
            sendError(peer, 'ROOM_ACCESS_DENIED', 'You are not a member of this room.');
            return;
        }
        if (peer.isClosed) return;

        if (room.status === 'finished') {
            sendError(peer, 'ROOM_FINISHED', 'Chat is closed because the match has ended.');
            return;
        }

        const sender = room.players.find((player) => player.id === peer.userId);
        if (!sender) {
            sendError(peer, 'ROOM_ACCESS_DENIED', 'You are not a member of this room.');
            return;
        }

        const chatMessage: RoomChatMessage = {
            id: randomUUID(),
            roomId,
            senderId: sender.id,
            senderName: sender.name,
            senderColor: sender.color,
            text,
            createdAt: new Date().toISOString(),
        };

        try {
            const key = roomChatKey(roomId);
            await redisClient.rPush(key, JSON.stringify(chatMessage));
            await redisClient.lTrim(key, -MAX_CHAT_HISTORY, -1);
            await redisClient.expire(key, CHAT_TTL_SECONDS);
        } catch (error) {
            console.error('Room chat Redis store failed:', error);
        }

        try {
            await redisClient.publish(
                'dicey:realtime',
                JSON.stringify({
                    type: 'room:chat',
                    roomId,
                    chatMessage,
                }),
            );
        } catch (error) {
            console.error('Room chat broadcast failed:', error);
            sendError(peer, 'CHAT_DELIVERY_FAILED', 'Could not deliver chat message.');
        }
        return;
    }

    sendError(peer, 'UNSUPPORTED_MESSAGE', 'Use room:subscribe, room:unsubscribe, room:chat or ping.');
};

export const removePeer = async (peer: WebSocketPeer): Promise<void> => {
    const roomIds = [...peer.rooms];
    peer.rooms.clear();

    // Remove local subscriptions first so a Redis outage cannot leak closed sockets.
    for (const roomId of roomIds) {
        const peers = connectionsByRoom.get(roomId);
        peers?.delete(peer);
        if (peers?.size === 0) connectionsByRoom.delete(roomId);
    }

    const userPeers = connectionsByUser.get(peer.userId);
    userPeers?.delete(peer);
    if (userPeers?.size === 0) connectionsByUser.delete(peer.userId);

    for (const roomId of roomIds) {
        try {
            const presenceKey = 'dicey:presence:' + roomId + ':' + peer.userId;
            await redisClient.sRem(presenceKey, peer.connectionId);
            if ((await redisClient.sCard(presenceKey)) === 0) {
                await redisClient.del(presenceKey);
                await redisClient.publish(
                    'dicey:realtime',
                    JSON.stringify({
                        type: 'room:presence',
                        roomId,
                        userId: peer.userId,
                        status: 'offline',
                    }),
                );
            }
        } catch (error) {
            // Redis TTL is the fallback when a process disappears during disconnect cleanup.
            console.error('Room presence disconnect cleanup failed:', error);
        }
    }
};
