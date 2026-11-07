import { randomBytes, randomUUID } from 'node:crypto';
import { redisClient } from '../config/redis.js';
import { AppError, ConflictError, ForbiddenError, NotFoundError } from '../auth/auth.errors.js';
import { createGame, moveToken, rollDice, rollSecureDice } from '../game/game.engine.js';
import { persistCompletedMatch } from '../matches/match-history.service.js';
import type { GameState, PlayerColor, PlayerInput } from '../game/game.types.js';

const ROOM_PREFIX = 'dicey:room:';
const ROOM_CODE_PREFIX = 'dicey:room-code:';
const ROOM_TTL_SECONDS = 24 * 60 * 60;
const ROOM_COLORS: PlayerColor[] = ['red', 'green', 'yellow', 'blue'];

export interface RoomPlayer extends PlayerInput {
    joinedAt: string;
}

export interface RoomDocument {
    id: string;
    code: string;
    ownerId: string;
    status: 'waiting' | 'playing' | 'finished';
    maxPlayers: number;
    isPrivate: boolean;
    players: RoomPlayer[];
    game: GameState | null;
    startedAt?: string;
    revision: number;
    createdAt: string;
    updatedAt: string;
}

const ROOM_CAS_SCRIPT = `
local current = redis.call('GET', KEYS[1])
if not current then return -1 end
local decoded = cjson.decode(current)
if tonumber(decoded.revision) ~= tonumber(ARGV[1]) then return 0 end
redis.call('SET', KEYS[1], ARGV[2], 'EX', ARGV[3])
redis.call('EXPIRE', KEYS[2], tonumber(ARGV[3]))
return 1
`;

const publishRoom = async (room: RoomDocument): Promise<void> => {
    try {
        await redisClient.publish('dicey:realtime', JSON.stringify({
            type: 'room:updated',
            roomId: room.id,
            revision: room.revision,
            room,
        }));
    } catch (error) {
        // The room write is already committed; clients can recover through a fresh snapshot.
        console.error('Room update broadcast failed:', error);
    }
};

const roomKey = (id: string): string => `${ROOM_PREFIX}${id}`;

const getRoom = async (id: string): Promise<RoomDocument> => {
    const raw = await redisClient.get(roomKey(id));
    if (!raw) throw new NotFoundError('Room not found or expired');
    return JSON.parse(raw) as RoomDocument;
};

const saveRoom = async (room: RoomDocument, expectedRevision: number): Promise<void> => {
    const result = await redisClient.eval(ROOM_CAS_SCRIPT, {
        keys: [roomKey(room.id), `${ROOM_CODE_PREFIX}${room.code}`],
        arguments: [String(expectedRevision), JSON.stringify(room), String(ROOM_TTL_SECONDS)],
    });
    if (Number(result) === -1) throw new NotFoundError('Room not found or expired');
    if (Number(result) !== 1) throw new ConflictError('Room changed. Refresh the room state and retry.');
    await publishRoom(room);
};

const makePlayer = (user: { userId: string; email: string }, color: PlayerColor): RoomPlayer => ({
    id: user.userId,
    name: user.email.split('@')[0].slice(0, 24),
    color,
    joinedAt: new Date().toISOString(),
});

const assertMember = (room: RoomDocument, userId: string): void => {
    if (!room.players.some((player) => player.id === userId)) {
        throw new ForbiddenError('You are not a member of this room.');
    }
};

export class RoomService {
    public async createRoom(
        user: { userId: string; email: string },
        options: { maxPlayers?: number; isPrivate?: boolean } = {},
    ): Promise<RoomDocument> {
        const maxPlayers = options.maxPlayers ?? 4;
        if (!Number.isInteger(maxPlayers) || maxPlayers < 2 || maxPlayers > 4) {
            throw new AppError('maxPlayers must be between 2 and 4.', 400, 'INVALID_ROOM_SIZE');
        }

        for (let attempt = 0; attempt < 5; attempt += 1) {
            const id = randomUUID();
            const code = randomBytes(4).toString('hex').slice(0, 6).toUpperCase();
            const now = new Date().toISOString();
            const room: RoomDocument = {
                id,
                code,
                ownerId: user.userId,
                status: 'waiting',
                maxPlayers,
                isPrivate: options.isPrivate ?? true,
                players: [makePlayer(user, ROOM_COLORS[0])],
                game: null,
                revision: 1,
                createdAt: now,
                updatedAt: now,
            };

            const codeCreated = await redisClient.set(
                `${ROOM_CODE_PREFIX}${code}`,
                id,
                { EX: ROOM_TTL_SECONDS, NX: true },
            );
            if (codeCreated !== 'OK') continue;

            const roomCreated = await redisClient.set(
                roomKey(id),
                JSON.stringify(room),
                { EX: ROOM_TTL_SECONDS, NX: true },
            );
            if (roomCreated !== 'OK') {
                await redisClient.del(`${ROOM_CODE_PREFIX}${code}`);
                continue;
            }

            await publishRoom(room);
            return room;
        }
        throw new AppError('Could not allocate a unique room code. Try again.', 503, 'ROOM_CODE_UNAVAILABLE');
    }

    public async joinRoom(
        user: { userId: string; email: string },
        code: string,
    ): Promise<RoomDocument> {
        const normalizedCode = code.trim().toUpperCase();
        const id = await redisClient.get(`${ROOM_CODE_PREFIX}${normalizedCode}`);
        if (!id) throw new NotFoundError('Room code is invalid or expired');

        for (let attempt = 0; attempt < 3; attempt += 1) {
            const room = await getRoom(id);
            const existing = room.players.find((player) => player.id === user.userId);
            if (existing) return room;
            if (room.status !== 'waiting') throw new ConflictError('This room has already started.');
            if (room.players.length >= room.maxPlayers) throw new ConflictError('This room is full.');

            const color = ROOM_COLORS.find((candidate) =>
                !room.players.some((player) => player.color === candidate),
            );
            if (!color) throw new ConflictError('No player slots are available.');

            const expectedRevision = room.revision;
            room.players.push(makePlayer(user, color));
            room.revision += 1;
            room.updatedAt = new Date().toISOString();
            try {
                await saveRoom(room, expectedRevision);
                return room;
            } catch (error) {
                if (!(error instanceof ConflictError) || attempt === 2) throw error;
            }
        }
        throw new ConflictError('Room is busy. Please retry.');
    }

    public async startRoom(roomId: string, userId: string): Promise<RoomDocument> {
        const room = await getRoom(roomId);
        if (room.ownerId !== userId) throw new ForbiddenError('Only the room owner can start the game.');
        if (room.status !== 'waiting') throw new ConflictError('Room has already started.');
        if (room.players.length < 2) throw new ConflictError('At least two players are required.');

        const expectedRevision = room.revision;
        room.game = createGame(room.players.map(({ id, name, color }) => ({ id, name, color })));
        room.status = 'playing';
        room.startedAt = new Date().toISOString();
        room.revision += 1;
        room.updatedAt = new Date().toISOString();
        await saveRoom(room, expectedRevision);
        return room;
    }

    public async roll(roomId: string, userId: string, expectedRevision: number): Promise<RoomDocument> {
        const room = await getRoom(roomId);
        assertMember(room, userId);
        if (room.status !== 'playing' || !room.game) throw new ConflictError('Game is not active.');
        if (room.revision !== expectedRevision) throw new ConflictError('Your game state is stale. Sync and retry.');

        const result = rollDice(room.game, userId, rollSecureDice());
        const expectedRoomRevision = room.revision;
        room.game = result.state;
        if (result.state.phase === 'finished') room.status = 'finished';
        room.revision += 1;
        room.updatedAt = new Date().toISOString();
        await saveRoom(room, expectedRoomRevision);
        return room;
    }

    public async move(
        roomId: string,
        userId: string,
        tokenId: string,
        expectedRevision: number,
    ): Promise<RoomDocument> {
        const room = await getRoom(roomId);
        assertMember(room, userId);
        if (room.status !== 'playing' || !room.game) throw new ConflictError('Game is not active.');
        if (room.revision !== expectedRevision) throw new ConflictError('Your game state is stale. Sync and retry.');

        const result = moveToken(room.game, userId, tokenId);
        const expectedRoomRevision = room.revision;
        room.game = result.state;
        if (result.state.phase === 'finished') room.status = 'finished';
        room.revision += 1;
        room.updatedAt = new Date().toISOString();
        await saveRoom(room, expectedRoomRevision);
        if (room.status === 'finished') await persistCompletedMatch(room);
        return room;
    }

    public async getRoomForMember(roomId: string, userId: string): Promise<RoomDocument> {
        const room = await getRoom(roomId);
        assertMember(room, userId);
        return room;
    }

    public async isMember(roomId: string, userId: string): Promise<boolean> {
        try {
            const room = await getRoom(roomId);
            return room.players.some((player) => player.id === userId);
        } catch {
            return false;
        }
    }
}

export const roomService = new RoomService();
export default roomService;
