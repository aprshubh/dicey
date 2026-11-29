import MatchHistory from './match-history.model.js';
import { redisClient } from '../../config/redis.js';
import type { RoomDocument } from '../rooms/room.service.js';
import type { PlayerColor } from '../game/game.types.js';

const PENDING_INDEX = 'dicey:match-history:pending';
const pendingKey = (historyId: string): string => 'dicey:match-history:pending:' + historyId;

export const getMatchHistoryId = (room: Pick<RoomDocument, 'id' | 'round'>): string =>
    room.round && room.round > 1 ? `${room.id}:r${room.round}` : room.id;

export const toHistoryRecord = (room: RoomDocument) => {
    if (!room.game?.winnerId || !room.startedAt) {
        throw new Error('Only completed rooms with a start time can be persisted.');
    }
    const completedAt = new Date(room.updatedAt);
    const startedAt = new Date(room.startedAt);
    const teamMode = Boolean(room.game.teamMode);
    const winnerTeamId = room.game.winnerTeamId ?? null;
    const winnerIds = teamMode && winnerTeamId
        ? room.game.players
            .filter((p) => p.teamId === winnerTeamId && p.finishRank !== 99)
            .map((p) => p.id)
        : [room.game.winnerId];
    return {
        roomId: getMatchHistoryId(room),
        ownerId: room.ownerId,
        gameType: room.gameType ?? room.game.gameType ?? 'ludo',
        players: room.game.players.map(({ id, name, color, teamId }) => ({
            userId: id,
            name,
            color,
            ...(teamId !== undefined ? { teamId } : {}),
        })),
        winnerId: room.game.winnerId,
        winnerIds,
        winnerTeamId,
        teamMode,
        tokensToWin: room.game.tokensToWin ?? 4,
        startedAt,
        completedAt,
        durationMs: Math.max(0, completedAt.getTime() - startedAt.getTime()),
    };
};

const writeHistory = async (record: ReturnType<typeof toHistoryRecord>): Promise<void> => {
    await MatchHistory.updateOne(
        { roomId: record.roomId },
        { $setOnInsert: record },
        { upsert: true },
    );
};

export const persistCompletedMatch = async (room: RoomDocument): Promise<void> => {
    const record = toHistoryRecord(room);
    const historyId = record.roomId;
    try {
        await writeHistory(record);
        await redisClient.multi().del(pendingKey(historyId)).sRem(PENDING_INDEX, historyId).exec();
    } catch (error) {
        // Room completion writes the history outbox atomically with the room in Redis.
        console.error('Match history persistence failed; the durable Redis outbox will retry it:', error);
    }
};

export const flushPendingMatchHistory = async (): Promise<void> => {
    const roomIds = await redisClient.sMembers(PENDING_INDEX);
    for (const roomId of roomIds) {
        try {
            const raw = await redisClient.get(pendingKey(roomId));
            if (!raw) {
                await redisClient.sRem(PENDING_INDEX, roomId);
                continue;
            }
            const record = JSON.parse(raw) as {
                roomId: string;
                ownerId: string;
                gameType?: 'ludo' | 'snakes_and_ladders';
                players: Array<{ userId: string; name: string; color: PlayerColor; teamId?: 1 | 2 }>;
                winnerId: string;
                winnerIds?: string[];
                winnerTeamId?: 1 | 2 | null;
                teamMode?: boolean;
                tokensToWin?: 1 | 4;
                startedAt: string;
                completedAt: string;
                durationMs: number;
            };
            await writeHistory({
                ...record,
                gameType: record.gameType ?? 'ludo',
                winnerIds: record.winnerIds ?? [record.winnerId],
                winnerTeamId: record.winnerTeamId ?? null,
                teamMode: Boolean(record.teamMode),
                tokensToWin: record.tokensToWin ?? 4,
                startedAt: new Date(record.startedAt),
                completedAt: new Date(record.completedAt),
            });
            await redisClient.multi().del(pendingKey(roomId)).sRem(PENDING_INDEX, roomId).exec();
        } catch (error) {
            console.error('Pending match history retry failed:', error);
        }
    }
};

export const startMatchHistoryWorker = (intervalMs = 15_000): (() => void) => {
    let running = false;
    const run = () => {
        if (running || !redisClient.isReady) return;
        running = true;
        void flushPendingMatchHistory()
            .catch((error: unknown) => {
                console.error('Match history outbox worker error:', error);
            })
            .finally(() => {
                running = false;
            });
    };
    const timer = setInterval(run, intervalMs);
    timer.unref();
    return () => clearInterval(timer);
};

export const getUserMatchHistory = async (userId: string, page: number, limit: number) => {
    const [items, total] = await Promise.all([
        MatchHistory.find({ 'players.userId': userId })
            .sort({ completedAt: -1 })
            .skip((page - 1) * limit)
            .limit(limit)
            .lean(),
        MatchHistory.countDocuments({ 'players.userId': userId }),
    ]);
    return { items, page, limit, total, totalPages: Math.ceil(total / limit) };
};

export const getUserMatchStats = async (userId: string) => {
    const [games, wins] = await Promise.all([
        MatchHistory.countDocuments({ 'players.userId': userId }),
        MatchHistory.countDocuments({ $or: [{ winnerId: userId }, { winnerIds: userId }] }),
    ]);
    return {
        gamesPlayed: games,
        wins,
        losses: games - wins,
        winRate: games === 0 ? 0 : Math.round((wins / games) * 10000) / 100,
    };
};
