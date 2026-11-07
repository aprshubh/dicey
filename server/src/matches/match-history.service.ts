import MatchHistory from './match-history.model.js';
import { redisClient } from '../config/redis.js';
import type { RoomDocument } from '../rooms/room.service.js';
import type { PlayerColor } from '../game/game.types.js';

const PENDING_INDEX = 'dicey:match-history:pending';
const pendingKey = (roomId: string): string => 'dicey:match-history:pending:' + roomId;

const toHistoryRecord = (room: RoomDocument) => {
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
    } catch (error) {
        console.error('Match history persistence failed; attempting durable Redis retry queue:', error);
        try {
            await redisClient.set(pendingKey(room.id), JSON.stringify(record), { EX: 30 * 24 * 60 * 60 });
            await redisClient.sAdd(PENDING_INDEX, room.id);
        } catch (queueError) {
            console.error('Could not queue pending match history; manual reconciliation may be required:', queueError);
        }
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

export const getUserMatchHistory = async (userId: string, page: number, limit: number) => {
    await flushPendingMatchHistory();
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
    await flushPendingMatchHistory();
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
