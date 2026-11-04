import { randomBytes } from 'node:crypto';
import { DEFAULT_LUDO_RULES } from '../game-engine/constants.js';
import { Types } from 'mongoose';
import { redisClient } from '../config/redis.js';
import {
    createGame,
    moveToken,
    passTurn,
    rollDice,
    type EngineResult,
    type LudoGameState,
    type LudoRules,
    PLAYER_COLORS,
} from '../game-engine/index.js';
import GameRoom, { type GameRoomDocument, type RoomVisibility } from './game-room.model.js';

const GAME_TTL_SECONDS = 6 * 60 * 60;
const FINISHED_GAME_TTL_SECONDS = 10 * 60;
const ROOM_COLORS = PLAYER_COLORS;

const stateKey = (roomId: string): string => `game:state:${roomId}`;
const roomCode = (): string => randomBytes(6).toString('hex').toUpperCase();

export class GameServiceError extends Error {
    constructor(public readonly code: string, message = code) {
        super(message);
        this.name = 'GameServiceError';
    }
}

const publicRoom = (room: GameRoomDocument) => ({
    id: room.id,
    code: room.code,
    ownerId: String(room.ownerId),
    visibility: room.visibility,
    maxPlayers: room.maxPlayers,
    status: room.status,
    players: room.players.map((player) => ({
        userId: String(player.userId),
        color: player.color,
        joinedAt: player.joinedAt,
    })),
    rules: room.rules,
    createdAt: room.createdAt,
});

const requireRoom = async (id: string): Promise<GameRoomDocument> => {
    if (!Types.ObjectId.isValid(id)) throw new GameServiceError('ROOM_NOT_FOUND');
    const room = await GameRoom.findById(id);
    if (!room || room.status === 'closed') {
        throw new GameServiceError('ROOM_NOT_FOUND');
    }
    if (room.expiresAt.getTime() <= Date.now()) {
        await Promise.all([room.deleteOne(), redisClient.del(stateKey(room.id))]);
        throw new GameServiceError('ROOM_EXPIRED');
    }
    return room;
};

const requireMember = (room: GameRoomDocument, userId: string): void => {
    if (!room.players.some((player) => String(player.userId) === userId)) {
        throw new GameServiceError('NOT_A_ROOM_MEMBER');
    }
};

const ensureRoomCapacityForUser = async (userId: string): Promise<void> => {
    const activeRooms = await GameRoom.countDocuments({
        'players.userId': new Types.ObjectId(userId),
        status: { $in: ['waiting', 'active'] },
        expiresAt: { $gt: new Date() },
    });
    if (activeRooms >= 3) {
        throw new GameServiceError('ROOM_LIMIT_REACHED', 'You can be in at most three open rooms at a time.');
    }
};

export const createRoom = async (
    userId: string,
    input: { visibility: RoomVisibility; maxPlayers: 2 | 3 | 4; rules?: Partial<LudoRules> },
) => {
    if (!Types.ObjectId.isValid(userId)) throw new GameServiceError('INVALID_USER');
    await ensureRoomCapacityForUser(userId);
    let code = roomCode();
    for (let attempt = 0; attempt < 5; attempt += 1) {
        if (!await GameRoom.exists({ code })) break;
        code = roomCode();
    }
    const room = await GameRoom.create({
        code,
        ownerId: new Types.ObjectId(userId),
        visibility: input.visibility,
        maxPlayers: input.maxPlayers,
        status: 'waiting',
        rules: { ...DEFAULT_LUDO_RULES, ...input.rules },
        players: [{ userId: new Types.ObjectId(userId), color: ROOM_COLORS[0], joinedAt: new Date() }],
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    });
    return publicRoom(room);
};

export const joinRoom = async (userId: string, code: string) => {
    const room = await GameRoom.findOne({ code: code.toUpperCase(), status: 'waiting', expiresAt: { $gt: new Date() } });
    if (!room) throw new GameServiceError('ROOM_NOT_JOINABLE');
    const existing = room.players.find((player) => String(player.userId) === userId);
    if (existing) return publicRoom(room);
    await ensureRoomCapacityForUser(userId);
    if (room.players.length >= room.maxPlayers) throw new GameServiceError('ROOM_FULL');
    room.players.push({
        userId: new Types.ObjectId(userId),
        color: ROOM_COLORS[room.players.length]!,
        joinedAt: new Date(),
    });
    try {
        await room.save();
    } catch (error) {
        if (error instanceof Error && error.name === 'VersionError') {
            throw new GameServiceError('ROOM_CHANGED', 'Room changed while joining. Please retry.');
        }
        throw error;
    }
    return publicRoom(room);
};

export const listPublicRooms = async () => {
    const rooms = await GameRoom.find({ visibility: 'public', status: 'waiting', expiresAt: { $gt: new Date() } })
        .sort({ createdAt: -1 }).limit(30);
    return rooms.map(publicRoom);
};

export const getRoomForUser = async (roomId: string, userId: string) => {
    const room = await requireRoom(roomId);
    requireMember(room, userId);
    return publicRoom(room);
};

export const startGame = async (roomId: string, userId: string) => {
    const room = await requireRoom(roomId);
    if (String(room.ownerId) !== userId) throw new GameServiceError('OWNER_ONLY');
    if (room.status !== 'waiting') throw new GameServiceError('ROOM_NOT_WAITING');
    if (room.players.length < 2) throw new GameServiceError('NOT_ENOUGH_PLAYERS');
    const state = createGame({
        id: room.id,
        players: room.players.map((player) => ({
            id: String(player.userId),
            color: player.color,
        })),
        rules: room.rules,
    });
    // Claim the waiting room with MongoDB optimistic concurrency before writing Redis.
    // A losing concurrent start request must never delete the winner's live game state.
    room.status = 'active';
    room.expiresAt = new Date(Date.now() + GAME_TTL_SECONDS * 1000);
    await room.save();
    try {
        await redisClient.set(stateKey(room.id), JSON.stringify(state), { EX: GAME_TTL_SECONDS });
    } catch (error) {
        room.status = 'waiting';
        room.expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
        await room.save().catch((rollbackError) => {
            console.error('Failed to roll back room after Redis start failure:', rollbackError);
        });
        throw error;
    }
    return { room: publicRoom(room), state };
};

export const getGameState = async (roomId: string, userId: string): Promise<LudoGameState> => {
    const room = await requireRoom(roomId);
    requireMember(room, userId);
    const raw = await redisClient.get(stateKey(room.id));
    if (!raw) throw new GameServiceError('GAME_STATE_EXPIRED');
    return JSON.parse(raw) as LudoGameState;
};

const compareAndSetState = async (
    roomId: string,
    currentVersion: number,
    nextState: LudoGameState,
): Promise<void> => {
    const script = `
        local current = redis.call('GET', KEYS[1])
        if not current then return -1 end
        local decoded = cjson.decode(current)
        if tonumber(decoded.version) ~= tonumber(ARGV[1]) then return 0 end
        redis.call('SET', KEYS[1], ARGV[2], 'EX', ARGV[3])
        return 1
    `;
    const result = Number(await redisClient.eval(script, {
        keys: [stateKey(roomId)],
        arguments: [String(currentVersion), JSON.stringify(nextState), String(
            nextState.status === 'completed' ? FINISHED_GAME_TTL_SECONDS : GAME_TTL_SECONDS,
        )],
    }));
    if (result === -1) throw new GameServiceError('GAME_STATE_EXPIRED');
    if (result !== 1) throw new GameServiceError('STALE_GAME_STATE', 'Game state changed. Sync and retry.');
};

export const applyGameAction = async (
    roomId: string,
    userId: string,
    expectedVersion: number,
    action: { type: 'roll' } | { type: 'move'; tokenId: string } | { type: 'pass' },
): Promise<EngineResult> => {
    const room = await requireRoom(roomId);
    requireMember(room, userId);
    if (room.status !== 'active') throw new GameServiceError('GAME_NOT_ACTIVE');
    const raw = await redisClient.get(stateKey(room.id));
    if (!raw) throw new GameServiceError('GAME_STATE_EXPIRED');
    const current = JSON.parse(raw) as LudoGameState;
    if (!Number.isInteger(expectedVersion) || current.version !== expectedVersion) {
        throw new GameServiceError('STALE_GAME_STATE', 'Game state changed. Sync and retry.');
    }

    let result: EngineResult;
    try {
        if (action.type === 'roll') result = rollDice(current, userId);
        else if (action.type === 'move') result = moveToken(current, userId, action.tokenId);
        else result = passTurn(current, userId);
    } catch (error) {
        const code = error instanceof Error ? error.message : 'INVALID_GAME_ACTION';
        throw new GameServiceError(code);
    }

    await compareAndSetState(room.id, current.version, result.state);
    if (result.state.status === 'completed') {
        room.status = 'completed';
        room.expiresAt = new Date(Date.now() + FINISHED_GAME_TTL_SECONDS * 1000);
        await room.save();
        // No match archive is kept. The final live snapshot expires shortly for reconnecting clients.
    }
    return result;
};

export const leaveRoom = async (roomId: string, userId: string) => {
    const room = await requireRoom(roomId);
    requireMember(room, userId);
    if (String(room.ownerId) === userId) throw new GameServiceError('OWNER_MUST_CLOSE_ROOM');
    if (room.status !== 'waiting') throw new GameServiceError('GAME_IN_PROGRESS');
    room.players = room.players.filter((player) => String(player.userId) !== userId) as typeof room.players;
    await room.save();
    return publicRoom(room);
};

export const closeRoom = async (roomId: string, userId: string) => {
    const room = await requireRoom(roomId);
    if (String(room.ownerId) !== userId) throw new GameServiceError('OWNER_ONLY');
    room.status = 'closed';
    await room.save();
    await redisClient.del(stateKey(room.id));
    await room.deleteOne();
    return { id: room.id, code: room.code, status: 'closed' as const };
};

export const resumeUserRooms = async (userId: string) => {
    const rooms = await GameRoom.find({
        'players.userId': new Types.ObjectId(userId),
        status: { $in: ['waiting', 'active', 'completed'] },
        expiresAt: { $gt: new Date() },
    }).sort({ updatedAt: -1 }).limit(10);

    const sessions: Array<{ room: ReturnType<typeof publicRoom>; state: LudoGameState | null }> = [];
    for (const room of rooms) {
        const rawState = room.status === 'waiting' ? null : await redisClient.get(stateKey(room.id));
        if (room.status !== 'waiting' && !rawState) {
            // Redis is the live-state authority. Never resume a room without its snapshot.
            await room.deleteOne();
            continue;
        }
        sessions.push({
            room: publicRoom(room),
            state: rawState ? JSON.parse(rawState) as LudoGameState : null,
        });
    }
    return sessions;
};

export const roomChannel = (roomId: string): string => `game:${roomId}`;
