import { randomUUID } from 'node:crypto';
import { redisClient } from '../../config/redis.js';
import roomService, { roomChatKey } from '../rooms/room.service.js';
import { roomKey } from '../rooms/room.store.js';
import { isPeerSessionValid } from './websocket.auth.js';
import type { JsonMessage, WebSocketPeer } from './websocket.peer.js';

export const connectionsByRoom = new Map<string, Set<WebSocketPeer>>();
export const connectionsByUser = new Map<string, Set<WebSocketPeer>>();

export interface RoomChatMessage {
    id: string;
    clientMessageId?: string;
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
const CHAT_RATE_WINDOW_SECONDS = Math.ceil(CHAT_RATE_WINDOW_MS / 1000);
const CHAT_RATE_MAX_MESSAGES = 5;
const CHAT_TTL_SECONDS = 24 * 60 * 60;
const CHAT_RECEIPT_TTL_SECONDS = 10 * 60;
const CHAT_CLIENT_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const STORE_CHAT_SCRIPT = `
local roomRaw = redis.call('GET', KEYS[3])
if not roomRaw then return 'ROOM_NOT_FOUND' end
local room = cjson.decode(roomRaw)
if room.status == 'finished' then return 'ROOM_FINISHED' end
local existing = redis.call('GET', KEYS[2])
if existing then return existing end
redis.call('RPUSH', KEYS[1], ARGV[1])
redis.call('LTRIM', KEYS[1], -tonumber(ARGV[2]), -1)
redis.call('EXPIRE', KEYS[1], tonumber(ARGV[3]))
if ARGV[4] ~= '0' then redis.call('SET', KEYS[2], ARGV[1], 'EX', tonumber(ARGV[4])) end
redis.call('PUBLISH', 'dicey:realtime', ARGV[5])
return false
`;
// Strip zero-width space/non-joiner, BiDi override characters, and non-whitespace ASCII control chars
// Preserve U+200D (ZWJ) so compound emoji like 👩‍💻 render intact
// eslint-disable-next-line no-control-regex
const CHAT_DISALLOWED_CHARS_RE = /[\u200B-\u200C\uFEFF\u202A-\u202E\u2066-\u2069\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g;
const chatRateByUser = new Map<string, number[]>();

const VOICE_SIGNAL_TYPES = new Set(['voice:offer', 'voice:answer', 'voice:ice']);
const VOICE_RATE_WINDOW_MS = 5_000;
const VOICE_RATE_MAX_MESSAGES = 80;
const MAX_VOICE_PAYLOAD_BYTES = 16_384;
const voiceRateByUser = new Map<string, number[]>();

const isVoiceRateLimited = (userId: string): boolean => {
    const now = Date.now();
    const recent = (voiceRateByUser.get(userId) ?? []).filter(
        (timestamp) => now - timestamp < VOICE_RATE_WINDOW_MS,
    );
    if (recent.length >= VOICE_RATE_MAX_MESSAGES) {
        voiceRateByUser.set(userId, recent);
        return true;
    }
    recent.push(now);
    voiceRateByUser.set(userId, recent);
    if (voiceRateByUser.size > 1000) {
        for (const [uid, timestamps] of voiceRateByUser) {
            if (timestamps.every((ts) => now - ts >= VOICE_RATE_WINDOW_MS)) {
                voiceRateByUser.delete(uid);
            }
        }
    }
    return false;
};

const isChatRateLimited = async (userId: string): Promise<boolean> => {
    if (redisClient.isReady) {
        try {
            const rateKey = `dicey:ratelimit:chat:${userId}`;
            const count = await redisClient.incr(rateKey);
            if (count === 1) {
                await redisClient.expire(rateKey, CHAT_RATE_WINDOW_SECONDS);
            }
            return count > CHAT_RATE_MAX_MESSAGES;
        } catch (error) {
            console.error('Redis chat rate limit check failed, falling back to memory:', error);
        }
    }
    const now = Date.now();
    const recent = (chatRateByUser.get(userId) ?? []).filter(
        (timestamp) => now - timestamp < CHAT_RATE_WINDOW_MS,
    );
    if (recent.length >= CHAT_RATE_MAX_MESSAGES) {
        chatRateByUser.set(userId, recent);
        return true;
    }
    recent.push(now);
    chatRateByUser.set(userId, recent);
    if (chatRateByUser.size > 1000) {
        for (const [uid, timestamps] of chatRateByUser) {
            if (timestamps.every((ts) => now - ts >= CHAT_RATE_WINDOW_MS)) {
                chatRateByUser.delete(uid);
            }
        }
    }
    return false;
};

const isValidVoiceSignalPayload = (type: string, payload: unknown): boolean => {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return false;
    }
    const record = payload as Record<string, unknown>;
    if (type === 'voice:offer' || type === 'voice:answer') {
        const sdp = record.sdp;
        if (!sdp || typeof sdp !== 'object' || Array.isArray(sdp)) return false;
        const sdpObj = sdp as Record<string, unknown>;
        const expectedType = type === 'voice:offer' ? 'offer' : 'answer';
        if (sdpObj.type !== expectedType) return false;
        return typeof sdpObj.sdp === 'string' && sdpObj.sdp.length > 0;
    }
    if (type === 'voice:ice') {
        const candidate = record.candidate;
        if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return false;
        const candidateObj = candidate as Record<string, unknown>;
        return typeof candidateObj.candidate === 'string';
    }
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
        const parsed: unknown = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
            sendError(peer, 'INVALID_MESSAGE', 'Message must be a JSON object.');
            return;
        }
        message = parsed as JsonMessage;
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
                await redisClient.publish(
                    'dicey:realtime',
                    JSON.stringify({
                        type: 'voice:leave',
                        roomId,
                        userId: peer.userId,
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
        const clientMessageId = typeof message.clientMessageId === 'string' && CHAT_CLIENT_ID.test(message.clientMessageId)
            ? message.clientMessageId.toLowerCase()
            : undefined;
        const fail = (code: string, detail: string) =>
            peer.send({ type: 'error', code, message: detail, clientMessageId });
        const roomId = typeof message.roomId === 'string' ? message.roomId : '';
        if (!roomId || !peer.rooms.has(roomId)) {
            fail('ROOM_NOT_SUBSCRIBED', 'Subscribe to the room before sending chat messages.');
            return;
        }

        const rawText = typeof message.text === 'string' ? message.text : '';
        const text = rawText.replace(CHAT_DISALLOWED_CHARS_RE, '').replace(/\s+/g, ' ').trim();
        if (!text) {
            fail('INVALID_CHAT_MESSAGE', 'Chat message cannot be empty.');
            return;
        }
        if (text.length > MAX_CHAT_LENGTH) {
            fail('CHAT_MESSAGE_TOO_LONG', `Chat message must be ${MAX_CHAT_LENGTH} characters or fewer.`);
            return;
        }
        if (peer.isClosed) return;

        let room;
        try {
            room = await roomService.getRoomForMember(roomId, peer.userId);
        } catch {
            fail('ROOM_ACCESS_DENIED', 'You are not a member of this room.');
            return;
        }
        if (peer.isClosed) return;

        if (room.status === 'finished') {
            fail('ROOM_FINISHED', 'Chat is closed because the match has ended.');
            return;
        }

        const sender = room.players.find((player) => player.id === peer.userId);
        if (!sender) {
            fail('ROOM_ACCESS_DENIED', 'You are not a member of this room.');
            return;
        }

        const chatMessage: RoomChatMessage = {
            id: randomUUID(),
            ...(clientMessageId ? { clientMessageId } : {}),
            roomId,
            senderId: sender.id,
            senderName: sender.name,
            senderColor: sender.color,
            text,
            createdAt: new Date().toISOString(),
        };

        const receiptKey = `dicey:room-chat-receipt:${roomId}:${peer.userId}:${clientMessageId ?? chatMessage.id}`;
        try {
            if (clientMessageId) {
                const receipt = await redisClient.get(receiptKey);
                if (receipt) {
                    peer.send({ type: 'room:chat', roomId, chatMessage: JSON.parse(receipt) });
                    return;
                }
            }
            if (await isChatRateLimited(peer.userId)) {
                fail('CHAT_RATE_LIMITED', 'You are sending messages too quickly. Please wait a moment.');
                return;
            }
            if (peer.isClosed) return;
            const replay = await redisClient.eval(STORE_CHAT_SCRIPT, {
                keys: [roomChatKey(roomId), receiptKey, roomKey(roomId)],
                arguments: [
                    JSON.stringify(chatMessage),
                    String(MAX_CHAT_HISTORY),
                    String(CHAT_TTL_SECONDS),
                    String(clientMessageId ? CHAT_RECEIPT_TTL_SECONDS : 0),
                    JSON.stringify({ type: 'room:chat', roomId, chatMessage }),
                ],
            });
            if (replay === 'ROOM_FINISHED') {
                fail('ROOM_FINISHED', 'Chat is closed because the match has ended.');
                return;
            }
            if (replay === 'ROOM_NOT_FOUND') {
                fail('ROOM_ACCESS_DENIED', 'This room is no longer available.');
                return;
            }
            if (typeof replay === 'string') {
                peer.send({ type: 'room:chat', roomId, chatMessage: JSON.parse(replay) });
            }
        } catch (error) {
            console.error('Room chat delivery failed:', error);
            fail('CHAT_DELIVERY_FAILED', 'Could not deliver chat message.');
        }
        return;
    }

    if (message.type === 'voice:state') {
        if (!(await isPeerSessionValid(peer))) return;
        const roomId = typeof message.roomId === 'string' ? message.roomId : '';
        if (!roomId || !peer.rooms.has(roomId)) {
            sendError(peer, 'ROOM_NOT_SUBSCRIBED', 'Subscribe to the room before using voice chat.');
            return;
        }
        if (isVoiceRateLimited(peer.userId)) {
            sendError(peer, 'VOICE_RATE_LIMITED', 'Voice signaling rate limit exceeded. Please wait a moment.');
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
            sendError(peer, 'ROOM_FINISHED', 'Voice chat is closed because the match has ended.');
            return;
        }

        const micOn = Boolean(message.micOn);
        const joined = message.joined === undefined ? true : Boolean(message.joined);
        try {
            await redisClient.publish(
                'dicey:realtime',
                JSON.stringify({
                    type: 'voice:state',
                    roomId,
                    userId: peer.userId,
                    micOn,
                    joined,
                }),
            );
        } catch (error) {
            console.error('Voice state broadcast failed:', error);
            sendError(peer, 'VOICE_SIGNAL_FAILED', 'Could not relay voice state. Please try again.');
        }
        return;
    }

    if (message.type === 'voice:sync-request') {
        if (!(await isPeerSessionValid(peer))) return;
        const roomId = typeof message.roomId === 'string' ? message.roomId : '';
        if (!roomId || !peer.rooms.has(roomId)) return;
        if (isVoiceRateLimited(peer.userId)) {
            sendError(peer, 'VOICE_RATE_LIMITED', 'Voice signaling rate limit exceeded. Please wait a moment.');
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
            sendError(peer, 'ROOM_FINISHED', 'Voice chat is closed because the match has ended.');
            return;
        }

        try {
            await redisClient.publish(
                'dicey:realtime',
                JSON.stringify({
                    type: 'voice:sync-request',
                    roomId,
                    userId: peer.userId,
                }),
            );
        } catch (error) {
            console.error('Voice sync broadcast failed:', error);
            sendError(peer, 'VOICE_SIGNAL_FAILED', 'Could not relay voice sync request. Please try again.');
        }
        return;
    }

    if (typeof message.type === 'string' && VOICE_SIGNAL_TYPES.has(message.type)) {
        if (!(await isPeerSessionValid(peer))) return;
        const roomId = typeof message.roomId === 'string' ? message.roomId : '';
        const targetUserId = typeof message.targetUserId === 'string' ? message.targetUserId : '';
        if (!roomId || !peer.rooms.has(roomId)) {
            sendError(peer, 'ROOM_NOT_SUBSCRIBED', 'Subscribe to the room before signaling voice.');
            return;
        }
        if (!targetUserId || targetUserId.length > 64 || targetUserId === peer.userId) {
            sendError(peer, 'INVALID_VOICE_TARGET', 'A valid targetUserId is required.');
            return;
        }
        if (isVoiceRateLimited(peer.userId)) {
            sendError(peer, 'VOICE_RATE_LIMITED', 'Voice signaling rate limit exceeded. Please wait a moment.');
            return;
        }

        const payload = message.payload;
        if (!isValidVoiceSignalPayload(message.type, payload)) {
            sendError(peer, 'INVALID_VOICE_PAYLOAD', 'Voice signaling payload is invalid.');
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
            sendError(peer, 'ROOM_FINISHED', 'Voice chat is closed because the match has ended.');
            return;
        }
        if (!room.players.some((player) => player.id === targetUserId)) {
            sendError(peer, 'INVALID_VOICE_TARGET', 'Target user is not a member of this room.');
            return;
        }

        let serialized: string;
        try {
            serialized = JSON.stringify({
                type: message.type,
                roomId,
                fromUserId: peer.userId,
                targetUserId,
                payload,
            });
        } catch {
            sendError(peer, 'INVALID_VOICE_PAYLOAD', 'Voice signaling payload could not be serialized.');
            return;
        }
        if (Buffer.byteLength(serialized, 'utf8') > MAX_VOICE_PAYLOAD_BYTES) {
            sendError(peer, 'VOICE_PAYLOAD_TOO_LARGE', 'Voice signaling payload exceeds size limit.');
            return;
        }

        try {
            await redisClient.publish('dicey:realtime', serialized);
        } catch (error) {
            console.error('Voice signal relay failed:', error);
            sendError(peer, 'VOICE_SIGNAL_FAILED', 'Could not relay voice signal. Please try again.');
        }
        return;
    }

    sendError(
        peer,
        'UNSUPPORTED_MESSAGE',
        'Use room:subscribe, room:unsubscribe, room:chat, voice:* or ping.',
    );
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
                await redisClient.publish(
                    'dicey:realtime',
                    JSON.stringify({
                        type: 'voice:leave',
                        roomId,
                        userId: peer.userId,
                    }),
                );
            }
        } catch (error) {
            // Redis TTL is the fallback when a process disappears during disconnect cleanup.
            console.error('Room presence disconnect cleanup failed:', error);
        }
    }
};
