import MatchHistory from './match-history.model.js';
import { redisClient } from '../config/redis.js';
import type { RoomDocument } from '../rooms/room.service.js';
import type { PlayerColor } from '../game/game.types.js';

const PENDING_INDEX = 'dicey:match-history:pending';
const pendingKey = (roomId: string): string => 'dicey:match-history:pending:' + roomId;

export const toHistoryRecord = (room: RoomDocument) => {
    if (!room.game?.winnerId || !room.startedAt) {
        throw new Error('Only completed rooms with a start time can be persisted.');
    }
    const completedAt = new Date(room.updatedAt);
    const startedAt = new Date(room.startedAt);
    return {
        roomId: room.id,
        ownerId: room.ownerId,
        players: room.players.map(({ id, name, color }) => ({
            userId: id,
            name,
            color,
        })),
        winnerId: room.game.winnerId,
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
    try {
        await writeHistory(record);
        await redisClient.multi().del(pendingKey(room.id)).sRem(PENDING_INDEX, room.id).exec();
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
                players: Array<{ userId: string; name: string; color: PlayerColor }>;
                winnerId: string;
                startedAt: string;
                completedAt: string;
                durationMs: number;
            };
            await writeHistory({
                ...record,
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
        MatchHistory.countDocuments({ winnerId: userId }),
    ]);
    return {
        gamesPlayed: games,
        wins,
        losses: games - wins,
        winRate: games === 0 ? 0 : Math.round((wins / games) * 10000) / 100,
    };
};
