import assert from 'node:assert/strict';
import type { Socket } from 'node:net';
import { redisClient } from '../src/config/redis.js';
import roomService from '../src/modules/rooms/room.service.js';
import {
    MAX_CONNECTIONS_PER_USER,
    SESSION_REPLACED_CLOSE_CODE,
    WebSocketPeer,
    type JsonMessage,
} from '../src/modules/realtime/websocket.peer.js';
import { handleClientMessage } from '../src/modules/realtime/websocket.handlers.js';
import { getTurnIceConfig } from '../src/modules/rooms/turn-credentials.js';
import { roomChatArchiveKey, roomChatKey } from '../src/modules/rooms/room.store.js';

function createMockSocket(): Socket {
    return {
        destroyed: false,
        writableLength: 0,
        on: () => undefined,
        setTimeout: () => undefined,
        write: () => true,
        end: () => undefined,
        destroy: () => undefined,
    } as unknown as Socket;
}

async function run() {
    console.log('--- STARTING VOICE & ONE-DEVICE REALTIME UNIT TESTS ---');

    // 1. One-device-only constants
    assert.equal(MAX_CONNECTIONS_PER_USER, 1, 'MAX_CONNECTIONS_PER_USER must be 1');
    assert.equal(SESSION_REPLACED_CLOSE_CODE, 4001, 'SESSION_REPLACED_CLOSE_CODE must be 4001');
    console.log('✓ One-device-only realtime constants verified');

    // 2. TURN credential helper surfaces relayConfigured accurately
    const prevSecret = process.env.TURN_SHARED_SECRET;
    const prevUrls = process.env.TURN_URLS;
    try {
        delete process.env.TURN_SHARED_SECRET;
        delete process.env.TURN_URLS;
        const empty = getTurnIceConfig('user-1', 1_700_000_000_000);
        assert.equal(empty.relayConfigured, false);
        assert.deepEqual(empty.iceServers, []);

        process.env.TURN_SHARED_SECRET = 'test-turn-secret';
        process.env.TURN_URLS = 'turn:turn.example.com:3478,turns:turn.example.com:5349';
        const configured = getTurnIceConfig('user-1', 1_700_000_000_000);
        assert.equal(configured.relayConfigured, true);
        assert.equal(configured.iceServers.length, 1);
        assert.equal(configured.iceServers[0].username, `${1_700_000_000 + 3600}:user-1`);
        assert.ok(configured.iceServers[0].credential.length > 0);
    } finally {
        if (prevSecret === undefined) delete process.env.TURN_SHARED_SECRET;
        else process.env.TURN_SHARED_SECRET = prevSecret;
        if (prevUrls === undefined) delete process.env.TURN_URLS;
        else process.env.TURN_URLS = prevUrls;
    }
    console.log('✓ TURN credential config & relayConfigured flag verified');

    // 3. Signaling errors (Redis publish failure & voice rate limit) notify the client
    const sentMessages: JsonMessage[] = [];
    const peer = new WebSocketPeer('voice-test-user', createMockSocket(), 1);
    peer.rooms.add('room-1');
    peer.send = (msg: JsonMessage) => {
        sentMessages.push(msg);
    };

    for (const raw of ['null', '[]', 'true', '1', '"ping"', '{']) {
        await handleClientMessage(peer, raw);
        assert.equal(sentMessages.pop()?.code, 'INVALID_MESSAGE');
    }
    await handleClientMessage(peer, '{"type":"unknown"}');
    assert.equal(sentMessages.pop()?.code, 'UNSUPPORTED_MESSAGE');

    // Stub Redis user status cache + publish + roomService
    const origGet = redisClient.get;
    const origPublish = redisClient.publish;
    const origGetRoomForMember = roomService.getRoomForMember;
    const origIsReadyDesc = Object.getOwnPropertyDescriptor(redisClient, 'isReady');
    try {
        Object.defineProperty(redisClient, 'isReady', { value: true, configurable: true });
        (redisClient as unknown as { get: (k: string) => Promise<string | null> }).get = async () =>
            JSON.stringify({ isActive: true, isVerified: true, authVersion: 1, passwordChangedAt: null });
        const closeEvents: number[] = [];
        const revokedPeer = new WebSocketPeer('revoked-user', createMockSocket(), 0);
        revokedPeer.close = (code) => { closeEvents.push(code ?? 1000); };
        revokedPeer.send = (message) => { assert.fail('Revoked connection sent ' + message.type); };
        await handleClientMessage(revokedPeer, '{"type":"ping"}');
        assert.deepEqual(closeEvents, [1008]);

        const nonMember = new WebSocketPeer('non-member', createMockSocket(), 1);
        nonMember.send = (message) => { sentMessages.push(message); };
        roomService.getRoomForMember = async () => { throw new Error('Room access denied'); };
        await handleClientMessage(nonMember, '{"type":"room:subscribe","roomId":"room-1"}');
        assert.equal(sentMessages.pop()?.code, 'ROOM_ACCESS_DENIED');
        assert.equal(nonMember.rooms.size, 0);

        (roomService as unknown as { getRoomForMember: typeof roomService.getRoomForMember }).getRoomForMember =
            async () =>
                ({
                    id: 'room-1',
                    status: 'waiting',
                    players: [{ id: 'voice-test-user' }, { id: 'peer-2' }],
                }) as never;
        (redisClient as unknown as { publish: () => Promise<number> }).publish = async () => {
            throw new Error('Redis unavailable');
        };

        await handleClientMessage(
            peer,
            JSON.stringify({
                type: 'voice:state',
                roomId: 'room-1',
                micOn: true,
                joined: true,
            }),
        );
        const pubErr = sentMessages.find((m) => m.type === 'error' && m.code === 'VOICE_SIGNAL_FAILED');
        assert.ok(pubErr, 'Expected VOICE_SIGNAL_FAILED error when Redis publish fails');

        // Exhaust voice rate limit (80 messages in 5s window)
        (redisClient as unknown as { publish: () => Promise<number> }).publish = async () => 1;
        sentMessages.length = 0;
        for (let i = 0; i < 82; i += 1) {
            await handleClientMessage(
                peer,
                JSON.stringify({
                    type: 'voice:ice',
                    roomId: 'room-1',
                    targetUserId: 'peer-2',
                    payload: { candidate: { candidate: `cand-${i}` } },
                }),
            );
        }
        const rateErr = sentMessages.find((m) => m.type === 'error' && m.code === 'VOICE_RATE_LIMITED');
        assert.ok(rateErr, 'Expected VOICE_RATE_LIMITED error after exceeding voice signaling rate limit');

        // 4. Chat archive key & atomic ROOM_FINISHED rejection + ZWJ emoji preservation
        assert.notEqual(roomChatKey('room-1'), roomChatArchiveKey('room-1'));
        const origEval = redisClient.eval;
        const origIncr = redisClient.incr;
        const origExpire = redisClient.expire;
        try {
            (redisClient as unknown as { incr: () => Promise<number> }).incr = async () => 1;
            (redisClient as unknown as { expire: () => Promise<number> }).expire = async () => 1;
            let capturedChatText = '';
            (redisClient as unknown as { eval: (script: string, opts: { keys: string[]; arguments: string[] }) => Promise<unknown> }).eval =
                async (_script, opts) => {
                    const parsed = JSON.parse(opts.arguments[0]) as { text: string };
                    capturedChatText = parsed.text;
                    return 'ROOM_FINISHED';
                };
            sentMessages.length = 0;
            await handleClientMessage(
                peer,
                JSON.stringify({
                    type: 'room:chat',
                    roomId: 'room-1',
                    text: 'Hi \u200B👩\u200D💻',
                }),
            );
            assert.equal(capturedChatText, 'Hi 👩\u200D💻', 'ZWJ emoji must be preserved while ZWSP is stripped');
            const finishedErr = sentMessages.find((m) => m.type === 'error' && m.code === 'ROOM_FINISHED');
            assert.ok(finishedErr, 'Atomic Lua ROOM_FINISHED sentinel must reject in-flight chat write');
        } finally {
            (redisClient as unknown as { eval: typeof origEval }).eval = origEval;
            (redisClient as unknown as { incr: typeof origIncr }).incr = origIncr;
            (redisClient as unknown as { expire: typeof origExpire }).expire = origExpire;
        }
    } finally {
        if (origIsReadyDesc) Object.defineProperty(redisClient, 'isReady', origIsReadyDesc);
        else delete (redisClient as unknown as Record<string, unknown>).isReady;
        (redisClient as unknown as { get: typeof origGet }).get = origGet;
        (redisClient as unknown as { publish: typeof origPublish }).publish = origPublish;
        (roomService as unknown as { getRoomForMember: typeof origGetRoomForMember }).getRoomForMember =
            origGetRoomForMember;
    }
    console.log('✓ Voice signaling error feedback (VOICE_SIGNAL_FAILED & VOICE_RATE_LIMITED) verified');
}

void run().catch((err) => {
    console.error(err);
    process.exit(1);
});
