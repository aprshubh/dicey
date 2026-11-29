import { randomBytes, randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { redisClient } from '../../config/redis.js';
import { AppError, ConflictError, ForbiddenError, NotFoundError } from '../../shared/errors/index.js';
import User from '../auth/auth.model.js';
import {
    createGameByType,
    forfeitPlayerByType,
    handleTurnTimeoutByType,
    moveTokenByType,
    resolveGameType,
    rollDiceByType,
    rollSecureDice,
} from '../game/index.js';
import type { GameType, PlayerColor, SnlEntryRule, TokensToWin } from '../game/game.types.js';
import { persistCompletedMatch } from '../matches/match-history.service.js';
import {
    OPPOSITE_COLOR,
    PUBLIC_ROOMS_KEY,
    ROOM_CHAT_PREFIX,
    ROOM_CODE_PREFIX,
    ROOM_COLORS,
    ROOM_TTL_SECONDS,
    TURN_DEADLINES_KEY,
    getRoom,
    publishMemberRemoved,
    publishRoom,
    roomChatKey,
    roomKey,
    saveRoom,
} from './room.store.js';
import type { PublicRoomSummary, RoomDocument, RoomPlayer } from './room.types.js';

export { ROOM_CHAT_PREFIX, roomChatKey };
export type { PublicRoomSummary, RoomDocument, RoomPlayer };

const resolvePlayerName = async (userId: string): Promise<string> => {
    if (mongoose.connection.readyState !== 1) return 'Player';
    try {
        const record = await User.findById(userId).select('name').lean();
        const trimmed = record?.name?.trim();
        if (trimmed) return trimmed.slice(0, 24);
    } catch {
        // Fallback if profile lookup fails transiently
    }
    return 'Player';
};

const makePlayer = (userId: string, name: string, color: PlayerColor): RoomPlayer => ({
    id: userId,
    name,
    color,
    joinedAt: new Date().toISOString(),
});

const assertMember = (room: RoomDocument, userId: string): void => {
    if (!room.players.some((player) => player.id === userId)) {
        throw new ForbiddenError('You are not a member of this room.');
    }
};

const ROOM_CAS_DELETE_SCRIPT = `
local current = redis.call('GET', KEYS[1])
if not current then return -1 end
local decoded = cjson.decode(current)
if tonumber(decoded.revision) ~= tonumber(ARGV[1]) then return 0 end
redis.call('DEL', KEYS[1], KEYS[2], KEYS[3])
redis.call('ZREM', KEYS[4], ARGV[2])
redis.call('ZREM', KEYS[5], ARGV[2])
return 1
`;

const deleteRoomIfRevision = async (room: RoomDocument, expectedRevision: number): Promise<void> => {
    const result = await redisClient.eval(ROOM_CAS_DELETE_SCRIPT, {
        keys: [
            roomKey(room.id),
            `${ROOM_CODE_PREFIX}${room.code}`,
            roomChatKey(room.id),
            TURN_DEADLINES_KEY,
            PUBLIC_ROOMS_KEY,
        ],
        arguments: [String(expectedRevision), room.id],
    });
    if (Number(result) === -1) throw new NotFoundError('Room not found or expired');
    if (Number(result) !== 1) throw new ConflictError('Room changed. Refresh the room state and retry.');
};

export class RoomService {
    public async createRoom(
        user: { userId: string; email: string },
        options: {
            gameType?: GameType;
            maxPlayers?: number;
            isPrivate?: boolean;
            teamMode?: boolean;
            tokensToWin?: TokensToWin;
            snlEntryRule?: SnlEntryRule;
        } = {},
    ): Promise<RoomDocument> {
        const gameType = resolveGameType(options.gameType);
        const isSnl = gameType === 'snakes_and_ladders';
        const teamMode = isSnl ? false : Boolean(options.teamMode);
        const tokensToWin: TokensToWin = isSnl ? 1 : (options.tokensToWin ?? 4);
        const snlEntryRule: SnlEntryRule | undefined = isSnl
            ? (options.snlEntryRule === 'open_on_six' ? 'open_on_six' : 'classic')
            : undefined;
        const maxPlayers = options.maxPlayers ?? 4;
        if (!Number.isInteger(maxPlayers) || maxPlayers < 2 || maxPlayers > 4) {
            throw new AppError('maxPlayers must be between 2 and 4.', 400, 'INVALID_ROOM_SIZE');
        }
        if (teamMode && maxPlayers !== 4) {
            throw new AppError('Team mode requires 4 players.', 400, 'INVALID_TEAM_MODE');
        }
        if (!isSnl && tokensToWin !== 1 && tokensToWin !== 4) {
            throw new AppError('tokensToWin must be 1 or 4.', 400, 'INVALID_WIN_MODE');
        }

        const playerName = await resolvePlayerName(user.userId);
        for (let attempt = 0; attempt < 5; attempt += 1) {
            const id = randomUUID();
            const code = randomBytes(4).toString('hex').slice(0, 6).toUpperCase();
            const now = new Date().toISOString();
            const room: RoomDocument = {
                id,
                code,
                ownerId: user.userId,
                gameType,
                status: 'waiting',
                maxPlayers,
                isPrivate: options.isPrivate ?? true,
                teamMode,
                tokensToWin,
                ...(snlEntryRule ? { snlEntryRule } : {}),
                players: [makePlayer(user.userId, playerName, ROOM_COLORS[0])],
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

            if (!room.isPrivate) {
                await redisClient.zAdd(PUBLIC_ROOMS_KEY, {
                    score: Date.now(),
                    value: room.id,
                });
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

        const playerName = await resolvePlayerName(user.userId);
        for (let attempt = 0; attempt < 3; attempt += 1) {
            const room = await getRoom(id);
            const existing = room.players.find((player) => player.id === user.userId);
            if (existing) return room;
            if (room.status !== 'waiting') throw new ConflictError('This room has already started.');
            if (room.players.length >= room.maxPlayers) throw new ConflictError('This room is full.');

            const preferredColors =
                room.maxPlayers === 2 && room.players.length === 1
                    ? [OPPOSITE_COLOR[room.players[0].color], ...ROOM_COLORS]
                    : ROOM_COLORS;
            const color = preferredColors.find((candidate) =>
                !room.players.some((player) => player.color === candidate),
            );
            if (!color) throw new ConflictError('No player slots are available.');

            const expectedRevision = room.revision;
            room.players.push(makePlayer(user.userId, playerName, color));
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
        if (room.teamMode && room.players.length !== 4) {
            throw new ConflictError('Team mode requires exactly 4 players.');
        }
        if (room.players.length < 2) throw new ConflictError('At least two players are required.');

        const expectedRevision = room.revision;
        // For 2-player matches (even in 3/4-player rooms started with 2 players), place players on opposite corners
        if (room.players.length === 2) {
            const oppositeColor = OPPOSITE_COLOR[room.players[0].color];
            if (room.players[1].color !== oppositeColor) {
                room.players[1].color = oppositeColor;
            }
        }
        room.game = createGameByType(
            room.gameType,
            room.players.map(({ id, name, color }) => ({ id, name, color })),
            {
                teamMode: Boolean(room.teamMode),
                tokensToWin: room.tokensToWin ?? 4,
                snlEntryRule: room.snlEntryRule,
            },
        );
        room.status = 'playing';
        room.startedAt = new Date().toISOString();
        room.revision += 1;
        room.updatedAt = new Date().toISOString();
        await saveRoom(room, expectedRevision);
        return room;
    }

    private async enforceTurnDeadline(room: RoomDocument): Promise<void> {
        const expiresAt = room.game?.turnExpiresAt;
        if (!expiresAt || !room.game || room.status !== 'playing') return;
        const deadlineMs = Date.parse(expiresAt);
        if (!Number.isFinite(deadlineMs) || Date.now() < deadlineMs) return;

        const expectedRoomRevision = room.revision;
        const result = handleTurnTimeoutByType(room.game);
        room.game = result.state;
        if (result.state.phase === 'finished') room.status = 'finished';
        room.revision += 1;
        room.updatedAt = new Date().toISOString();
        await saveRoom(room, expectedRoomRevision);
        if (room.status === 'finished') await persistCompletedMatch(room);
        throw new AppError('Your turn has expired. Turn advanced to the next player.', 409, 'TURN_EXPIRED');
    }

    public async roll(roomId: string, userId: string, expectedRevision: number): Promise<RoomDocument> {
        const room = await getRoom(roomId);
        assertMember(room, userId);
        if (room.status !== 'playing' || !room.game) throw new ConflictError('Game is not active.');
        if (room.revision !== expectedRevision) throw new ConflictError('Your game state is stale. Sync and retry.');
        await this.enforceTurnDeadline(room);

        const result = rollDiceByType(room.game, userId, rollSecureDice());
        const expectedRoomRevision = room.revision;
        room.game = result.state;
        if (result.state.phase === 'finished') room.status = 'finished';
        room.revision += 1;
        room.updatedAt = new Date().toISOString();
        await saveRoom(room, expectedRoomRevision);
        if (room.status === 'finished') await persistCompletedMatch(room);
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
        await this.enforceTurnDeadline(room);

        const result = moveTokenByType(room.game, userId, tokenId);
        const expectedRoomRevision = room.revision;
        room.game = result.state;
        if (result.state.phase === 'finished') room.status = 'finished';
        room.revision += 1;
        room.updatedAt = new Date().toISOString();
        await saveRoom(room, expectedRoomRevision);
        if (room.status === 'finished') await persistCompletedMatch(room);
        return room;
    }

    public async timeout(
        roomId: string,
        userId: string,
        expectedRevision: number,
    ): Promise<RoomDocument> {
        const room = await getRoom(roomId);
        assertMember(room, userId);
        if (room.status !== 'playing' || !room.game) throw new ConflictError('Game is not active.');
        if (room.revision !== expectedRevision) throw new ConflictError('Your game state is stale. Sync and retry.');

        const expiresMs = room.game.turnExpiresAt ? Date.parse(room.game.turnExpiresAt) : Number.NaN;
        if (!Number.isFinite(expiresMs) || expiresMs > Date.now()) {
            throw new AppError('The current turn has not expired yet.', 409, 'TURN_NOT_EXPIRED');
        }

        const result = handleTurnTimeoutByType(room.game);
        const expectedRoomRevision = room.revision;
        room.game = result.state;
        if (result.state.phase === 'finished') room.status = 'finished';
        room.revision += 1;
        room.updatedAt = new Date().toISOString();
        await saveRoom(room, expectedRoomRevision);
        if (room.status === 'finished') await persistCompletedMatch(room);
        return room;
    }

    public async leaveRoom(
        roomId: string,
        userId: string,
    ): Promise<RoomDocument | { message: string; dissolved: boolean }> {
        for (let attempt = 0; attempt < 3; attempt += 1) {
            const room = await getRoom(roomId);
            assertMember(room, userId);

            try {
                if (room.status === 'waiting') {
                    const remaining = room.players.filter((p) => p.id !== userId);
                    if (remaining.length === 0) {
                        await deleteRoomIfRevision(room, room.revision);
                        await publishRoom({
                            ...room,
                            status: 'finished',
                            revision: room.revision + 1,
                        });
                        return { message: 'Room dissolved because all players left.', dissolved: true };
                    }

                    const expectedRevision = room.revision;
                    room.players = remaining;
                    if (room.ownerId === userId) {
                        room.ownerId = remaining[0].id;
                    }
                    room.revision += 1;
                    room.updatedAt = new Date().toISOString();
                    await saveRoom(room, expectedRevision);
                    await publishMemberRemoved(room.id, userId);
                    return room;
                }

                if (room.status === 'playing' && room.game) {
                    const gamePlayer = room.game.players.find((p) => p.id === userId);
                    // Already-forfeited (or solo-finished) players can leave cleanly without re-forfeiting
                    if (!gamePlayer || gamePlayer.finishRank === 99 || (!room.game.teamMode && gamePlayer.finishRank !== null)) {
                        return room;
                    }
                    const expectedRevision = room.revision;
                    const result = forfeitPlayerByType(room.game, userId);
                    room.game = result.state;
                    if (result.state.phase === 'finished') {
                        room.status = 'finished';
                    }
                    room.revision += 1;
                    room.updatedAt = new Date().toISOString();
                    await saveRoom(room, expectedRevision);
                    if (room.status === 'finished') {
                        await persistCompletedMatch(room);
                    }
                    return room;
                }

                if (room.status === 'finished') {
                    const remaining = room.players.filter((p) => p.id !== userId);
                    if (remaining.length === 0) {
                        await deleteRoomIfRevision(room, room.revision);
                        return { message: 'Room closed because all players left.', dissolved: true };
                    }
                    const expectedRevision = room.revision;
                    room.players = remaining;
                    if (room.ownerId === userId) {
                        room.ownerId = remaining[0].id;
                    }
                    if (Array.isArray(room.rematchVotes)) {
                        room.rematchVotes = room.rematchVotes.filter((id) => id !== userId);
                    }
                    room.revision += 1;
                    room.updatedAt = new Date().toISOString();
                    await saveRoom(room, expectedRevision, { persistHistory: false });
                    await publishMemberRemoved(room.id, userId);
                    return room;
                }

                return room;
            } catch (error) {
                if (!(error instanceof ConflictError) || attempt === 2) throw error;
            }
        }
        throw new ConflictError('Room is busy. Please retry.');
    }

    public async listPublicRooms(limit = 20): Promise<PublicRoomSummary[]> {
        if (!redisClient.isReady) return [];
        const safeLimit = Math.max(1, Math.min(50, Math.floor(limit)));
        const candidateIds = await redisClient.zRange(PUBLIC_ROOMS_KEY, 0, safeLimit * 2 - 1, {
            REV: true,
        });
        if (candidateIds.length === 0) return [];

        const rawRooms = await redisClient.mGet(candidateIds.map((id) => roomKey(id)));
        const staleIds: string[] = [];
        const rooms: PublicRoomSummary[] = [];

        for (let i = 0; i < candidateIds.length; i += 1) {
            const raw = rawRooms[i];
            if (!raw) {
                staleIds.push(candidateIds[i]);
                continue;
            }
            try {
                const room = JSON.parse(raw) as RoomDocument;
                if (room.isPrivate || room.status !== 'waiting' || room.players.length >= room.maxPlayers) {
                    staleIds.push(candidateIds[i]);
                    continue;
                }
                const owner = room.players.find((p) => p.id === room.ownerId) ?? room.players[0];
                rooms.push({
                    id: room.id,
                    code: room.code,
                    gameType: resolveGameType(room.gameType),
                    ownerName: owner?.name ?? 'Player',
                    playerCount: room.players.length,
                    maxPlayers: room.maxPlayers,
                    teamMode: Boolean(room.teamMode),
                    tokensToWin: room.tokensToWin ?? 4,
                    ...(room.snlEntryRule ? { snlEntryRule: room.snlEntryRule } : {}),
                    createdAt: room.createdAt,
                });
                if (rooms.length >= safeLimit) break;
            } catch {
                staleIds.push(candidateIds[i]);
            }
        }

        if (staleIds.length > 0) {
            await redisClient.zRem(PUBLIC_ROOMS_KEY, staleIds).catch(() => {});
        }
        return rooms;
    }

    public async requestRematch(roomId: string, userId: string): Promise<RoomDocument> {
        for (let attempt = 0; attempt < 3; attempt += 1) {
            const room = await getRoom(roomId);
            assertMember(room, userId);
            if (room.status !== 'finished') {
                throw new ConflictError('Rematch is only available after the match finishes.');
            }
            const forfeitedIds = new Set(
                (room.game?.players ?? [])
                    .filter((p) => p.finishRank === 99)
                    .map((p) => p.id),
            );
            const eligiblePlayers = room.players.filter((p) => !forfeitedIds.has(p.id));
            if (forfeitedIds.has(userId)) {
                throw new ForbiddenError('Forfeited players cannot vote for a rematch.');
            }
            if (eligiblePlayers.length < 2) {
                throw new ConflictError('At least two active players are required for a rematch.');
            }
            if (room.teamMode && eligiblePlayers.length !== 4) {
                throw new ConflictError('Team mode requires 4 active players for a rematch.');
            }

            const existingVotes = (Array.isArray(room.rematchVotes) ? room.rematchVotes : [])
                .filter((id) => eligiblePlayers.some((p) => p.id === id));
            const votes = existingVotes.includes(userId)
                ? [...existingVotes]
                : [...existingVotes, userId];

            const expectedRevision = room.revision;
            const evictedIds = room.players.filter((p) => forfeitedIds.has(p.id)).map((p) => p.id);
            const allVoted = eligiblePlayers.every((p) => votes.includes(p.id));
            if (allVoted) {
                room.players = eligiblePlayers;
                if (!room.players.some((p) => p.id === room.ownerId)) {
                    room.ownerId = room.players[0].id;
                }
                if (room.players.length === 2) {
                    const oppositeColor = OPPOSITE_COLOR[room.players[0].color];
                    if (room.players[1].color !== oppositeColor) {
                        room.players[1].color = oppositeColor;
                    }
                }
                room.round = (room.round ?? 1) + 1;
                room.rematchVotes = [];
                room.game = createGameByType(
                    room.gameType,
                    room.players.map(({ id, name, color }) => ({ id, name, color })),
                    {
                        teamMode: Boolean(room.teamMode),
                        tokensToWin: room.tokensToWin ?? 4,
                        snlEntryRule: room.snlEntryRule,
                    },
                );
                room.status = 'playing';
                room.startedAt = new Date().toISOString();
            } else {
                room.rematchVotes = votes;
            }
            room.revision += 1;
            room.updatedAt = new Date().toISOString();

            try {
                await saveRoom(room, expectedRevision, { persistHistory: false });
                if (allVoted) {
                    for (const id of evictedIds) {
                        await publishMemberRemoved(room.id, id);
                    }
                }
                return room;
            } catch (error) {
                if (!(error instanceof ConflictError) || attempt === 2) throw error;
            }
        }
        throw new ConflictError('Room is busy. Please retry.');
    }

    public async getRoomForMember(roomId: string, userId: string): Promise<RoomDocument> {
        const room = await getRoom(roomId);
        assertMember(room, userId);
        return room;
    }

    public async processExpiredTurn(roomId: string): Promise<boolean> {
        let room: RoomDocument;
        try {
            room = await getRoom(roomId);
        } catch {
            await redisClient.zRem(TURN_DEADLINES_KEY, roomId);
            return false;
        }
        if (room.status !== 'playing' || !room.game?.turnExpiresAt) {
            await redisClient.zRem(TURN_DEADLINES_KEY, roomId);
            return false;
        }
        const deadlineMs = Date.parse(room.game.turnExpiresAt);
        if (!Number.isFinite(deadlineMs) || Date.now() < deadlineMs) {
            return false;
        }
        const expectedRoomRevision = room.revision;
        const result = handleTurnTimeoutByType(room.game);
        room.game = result.state;
        if (result.state.phase === 'finished') room.status = 'finished';
        room.revision += 1;
        room.updatedAt = new Date().toISOString();
        try {
            await saveRoom(room, expectedRoomRevision);
            if (room.status === 'finished') await persistCompletedMatch(room);
            return true;
        } catch (err) {
            // Another instance already transitioned this room via CAS
            if (err instanceof ConflictError) return false;
            throw err;
        }
    }

    public async sweepExpiredTurns(limit = 20): Promise<number> {
        if (!redisClient.isReady) return 0;
        const expiredRoomIds = await redisClient.zRangeByScore(TURN_DEADLINES_KEY, '-inf', Date.now(), {
            LIMIT: { offset: 0, count: limit },
        });
        let processed = 0;
        for (const roomId of expiredRoomIds) {
            try {
                if (await this.processExpiredTurn(roomId)) processed += 1;
            } catch (error) {
                console.error(`Turn timeout sweep failed for room ${roomId}:`, error);
                const isDeterministicError =
                    (error instanceof AppError && error.statusCode < 500) ||
                    error instanceof SyntaxError ||
                    error instanceof TypeError ||
                    error instanceof RangeError;
                if (isDeterministicError) {
                    await redisClient.zRem(TURN_DEADLINES_KEY, roomId).catch(() => {});
                } else {
                    await redisClient
                        .zAdd(TURN_DEADLINES_KEY, { score: Date.now() + 60_000, value: roomId })
                        .catch(() => {});
                }
            }
        }
        return processed;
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
