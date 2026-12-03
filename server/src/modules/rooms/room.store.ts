import { redisClient } from '../../config/redis.js';
import { ConflictError, NotFoundError } from '../../shared/errors/index.js';
import type { PlayerColor } from '../game/game.types.js';
import { getMatchHistoryId, toHistoryRecord } from '../matches/match-history.service.js';
import type { RoomDocument } from './room.types.js';

export const ROOM_PREFIX = 'dicey:room:';
export const ROOM_CODE_PREFIX = 'dicey:room-code:';
export const ROOM_CHAT_PREFIX = 'dicey:room-chat:';
export const ROOM_CHAT_ARCHIVE_PREFIX = 'dicey:room-chat-archive:';
export const TURN_DEADLINES_KEY = 'dicey:room:turn-deadlines';
export const PUBLIC_ROOMS_KEY = 'dicey:rooms:public';
export const ROOM_TTL_SECONDS = 24 * 60 * 60;
export const ROOM_CHAT_ARCHIVE_TTL_SECONDS = 15 * 60;
export const ROOM_COLORS: PlayerColor[] = ['red', 'green', 'yellow', 'blue'];
export const OPPOSITE_COLOR: Record<PlayerColor, PlayerColor> = {
    red: 'yellow',
    yellow: 'red',
    green: 'blue',
    blue: 'green',
};

export const roomKey = (id: string): string => `${ROOM_PREFIX}${id}`;
export const roomChatKey = (roomId: string): string => `${ROOM_CHAT_PREFIX}${roomId}`;
export const roomChatArchiveKey = (roomId: string): string => `${ROOM_CHAT_ARCHIVE_PREFIX}${roomId}`;

const ROOM_CAS_SCRIPT = `
local current = redis.call('GET', KEYS[1])
if not current then return -1 end
local decoded = cjson.decode(current)
if tonumber(decoded.revision) ~= tonumber(ARGV[1]) then return 0 end
redis.call('SET', KEYS[1], ARGV[2], 'EX', ARGV[3])
redis.call('EXPIRE', KEYS[2], tonumber(ARGV[3]))
if ARGV[4] ~= '' then
    redis.call('SET', KEYS[3], ARGV[4], 'EX', 2592000)
    redis.call('SADD', KEYS[4], ARGV[8])
end
if ARGV[6] ~= '' then
    redis.call('ZADD', KEYS[5], tonumber(ARGV[6]), ARGV[5])
else
    redis.call('ZREM', KEYS[5], ARGV[5])
end
if ARGV[7] ~= '' then
    redis.call('ZADD', KEYS[6], tonumber(ARGV[7]), ARGV[5])
else
    redis.call('ZREM', KEYS[6], ARGV[5])
end
if ARGV[9] == '1' then
    if redis.call('EXISTS', KEYS[7]) == 1 then
        redis.call('RENAME', KEYS[7], KEYS[8])
        redis.call('EXPIRE', KEYS[8], tonumber(ARGV[10]))
    end
end
return 1
`;

export const publishRoom = async (room: RoomDocument): Promise<void> => {
    try {
        await redisClient.publish('dicey:realtime', JSON.stringify({
            type: 'room:updated',
            roomId: room.id,
            revision: room.revision,
            serverTime: new Date().toISOString(),
            room,
        }));
    } catch (error) {
        // The room write is already committed; clients can recover through a fresh snapshot.
        console.error('Room update broadcast failed:', error);
    }
};

export const publishMemberRemoved = async (roomId: string, userId: string): Promise<void> => {
    try {
        await redisClient.publish('dicey:realtime', JSON.stringify({
            type: 'room:member-removed',
            roomId,
            userId,
        }));
    } catch (error) {
        console.error('Room member removal broadcast failed:', error);
    }
};

export const getRoom = async (id: string): Promise<RoomDocument> => {
    const raw = await redisClient.get(roomKey(id));
    if (!raw) throw new NotFoundError('Room not found or expired');
    return JSON.parse(raw) as RoomDocument;
};

export const saveRoom = async (
    room: RoomDocument,
    expectedRevision: number,
    options: { persistHistory?: boolean } = {},
): Promise<void> => {
    const persistHistory = options.persistHistory ?? true;
    const historyId = getMatchHistoryId(room);
    const historyRecord = persistHistory && room.status === 'finished' && room.game?.winnerId && room.startedAt
        ? JSON.stringify(toHistoryRecord(room))
        : '';
    const deadlineMs = room.status === 'playing' && room.game?.turnExpiresAt
        ? Date.parse(room.game.turnExpiresAt)
        : Number.NaN;
    const deadlineArg = Number.isFinite(deadlineMs) ? String(deadlineMs) : '';
    const isPublicWaiting = !room.isPrivate && room.status === 'waiting' && room.players.length < room.maxPlayers;
    const createdMs = Date.parse(room.createdAt);
    const publicScoreArg = isPublicWaiting ? String(Number.isFinite(createdMs) ? createdMs : Date.now()) : '';

    const result = await redisClient.eval(ROOM_CAS_SCRIPT, {
        keys: [
            roomKey(room.id),
            `${ROOM_CODE_PREFIX}${room.code}`,
            `dicey:match-history:pending:${historyId}`,
            'dicey:match-history:pending',
            TURN_DEADLINES_KEY,
            PUBLIC_ROOMS_KEY,
            roomChatKey(room.id),
            roomChatArchiveKey(room.id),
        ],
        arguments: [
            String(expectedRevision),
            JSON.stringify(room),
            String(ROOM_TTL_SECONDS),
            historyRecord,
            room.id,
            deadlineArg,
            publicScoreArg,
            historyId,
            room.status === 'finished' ? '1' : '0',
            String(ROOM_CHAT_ARCHIVE_TTL_SECONDS),
        ],
    });
    if (Number(result) === -1) throw new NotFoundError('Room not found or expired');
    if (Number(result) !== 1) throw new ConflictError('Room changed. Refresh the room state and retry.');
    await publishRoom(room);
};
