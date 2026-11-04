import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import mongoose from 'mongoose';
import { io as createClient, type Socket as ClientSocket } from 'socket.io-client';
import { test } from 'node:test';
import User from '../src/auth/auth.model.js';
import { generateAccessToken } from '../src/auth/utils/token.util.js';
import connectDB from '../src/config/db.js';
import connectRedis, { redisClient } from '../src/config/redis.js';
import GameRoom from '../src/game/game-room.model.js';
import { createGameGateway } from '../src/game/game.gateway.js';

const connectSocket = async (token: string): Promise<ClientSocket> => {
    const socket = createClient('http://127.0.0.1', {
        autoConnect: false,
        transports: ['websocket'],
        auth: { token },
        reconnection: false,
    });
    await new Promise<void>((resolve, reject) => {
        socket.once('connect', resolve);
        socket.once('connect_error', reject);
        socket.connect();
    });
    return socket;
};

const emitAck = <T>(socket: ClientSocket, event: string, payload?: unknown): Promise<T> =>
    new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error(`Timed out waiting for ${event} acknowledgement`)), 5_000);
        socket.emit(event, payload, (response: { ok: boolean; data?: T; error?: { code: string; message: string } }) => {
            clearTimeout(timeout);
            if (response.ok) resolve(response.data as T);
            else reject(Object.assign(new Error(response.error?.message), { code: response.error?.code }));
        });
    });

test('authenticated Socket.IO room lifecycle and authoritative turn validation', async () => {
    await connectDB(process.env.MONGO_URI!);
    await connectRedis();

    const suffix = `${Date.now()}_${Math.random().toString(16).slice(2)}`;
    const users = await User.create([
        { name: 'Gateway Player One', email: `gateway_one_${suffix}@example.com`, password: 'GatewayPassword123!', isVerified: true },
        { name: 'Gateway Player Two', email: `gateway_two_${suffix}@example.com`, password: 'GatewayPassword123!', isVerified: true },
    ]);

    const firstToken = generateAccessToken({ userId: String(users[0]!._id), email: users[0]!.email, role: 'user' });
    const secondToken = generateAccessToken({ userId: String(users[1]!._id), email: users[1]!.email, role: 'user' });

    const httpServer = createServer();
    const gateway = await createGameGateway(httpServer);
    let first: ClientSocket | undefined;
    let second: ClientSocket | undefined;
    let roomId: string | undefined;

    try {
        await new Promise<void>((resolve, reject) => {
            httpServer.once('error', reject);
            httpServer.listen(0, '127.0.0.1', () => resolve());
        });
        const address = httpServer.address();
        assert.ok(address && typeof address !== 'string');
        const url = `http://127.0.0.1:${address.port}`;
        first = createClient(url, { autoConnect: false, transports: ['websocket'], auth: { token: firstToken }, reconnection: false });
        second = createClient(url, { autoConnect: false, transports: ['websocket'], auth: { token: secondToken }, reconnection: false });

        await Promise.all([
            new Promise<void>((resolve, reject) => {
                first!.once('connect', resolve);
                first!.once('connect_error', reject);
                first!.connect();
            }),
            new Promise<void>((resolve, reject) => {
                second!.once('connect', resolve);
                second!.once('connect_error', reject);
                second!.connect();
            }),
        ]);

        const created = await emitAck<{ id: string; code: string }>(first, 'game:room:create', {
            visibility: 'private',
            maxPlayers: 2,
        });
        roomId = created.id;
        assert.match(created.code, /^[A-F0-9]{12}$/);

        const joined = await emitAck<{ id: string; players: unknown[] }>(second, 'game:room:join', { code: created.code });
        assert.equal(joined.id, roomId);
        assert.equal(joined.players.length, 2);

        const started = await emitAck<{ state: { version: number; currentPlayerIndex: number } }>(
            first,
            'game:room:start',
            { roomId },
        );
        assert.equal(started.state.version, 0);
        assert.equal(started.state.currentPlayerIndex, 0);

        const rolled = await emitAck<{ state: { version: number; diceValue: number | null } }>(
            first,
            'game:roll',
            { roomId, expectedVersion: 0 },
        );
        assert.equal(rolled.state.version, 1);
        assert.ok(rolled.state.diceValue === null || (rolled.state.diceValue >= 1 && rolled.state.diceValue <= 6));

        await assert.rejects(
            emitAck(second, 'game:roll', { roomId, expectedVersion: 1 }),
            (error: Error & { code?: string }) => error.code === 'NOT_YOUR_TURN',
        );

        const closed = await emitAck<{ status: string }>(first, 'game:room:close', { roomId });
        assert.equal(closed.status, 'closed');
        roomId = undefined;
    } finally {
        first?.disconnect();
        second?.disconnect();
        if (roomId) {
            await GameRoom.deleteOne({ _id: roomId }).catch(() => undefined);
            await redisClient.del(`game:state:${roomId}`).catch(() => undefined);
        }
        await gateway.close();
        await User.deleteMany({ _id: { $in: users.map((user) => user._id) } });
        if (redisClient.isOpen) await redisClient.quit();
        await mongoose.disconnect();
    }
});
