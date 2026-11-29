import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { redisClient } from '../../config/redis.js';
import { AppError } from '../../shared/errors/index.js';
import { User } from '../auth/auth.model.js';
import roomService from '../rooms/room.service.js';
import { Friendship, makeFriendPairKey, type IFriendshipDocument } from './friendship.model.js';

export interface FriendUserSummary {
    id: string;
    name: string;
    username?: string;
}

export interface FriendEntry extends FriendUserSummary {
    friendshipId: string;
    since: string;
}

export interface FriendRequestEntry {
    id: string;
    user: FriendUserSummary;
    createdAt: string;
}

export interface UserSearchResult extends FriendUserSummary {
    relation: 'none' | 'friends' | 'incoming' | 'outgoing';
    requestId?: string;
}

export interface RoomInviteEntry {
    id: string;
    roomId: string;
    roomCode: string;
    gameType: 'ludo' | 'snakes_and_ladders';
    maxPlayers: number;
    teamMode: boolean;
    tokensToWin: number;
    fromUserId: string;
    fromName: string;
    fromUsername?: string;
    createdAt: string;
}

const INVITE_TTL_SECONDS = 5 * 60;
const INVITE_COOLDOWN_SECONDS = 30;
const MAX_PENDING_INVITES = 15;
const MAX_FRIENDSHIPS_OVERVIEW = 200;
const MAX_SEARCH_QUERY_LENGTH = 32;
const roomInvitesKey = (userId: string) => `dicey:room-invites:${userId}`;
const roomInviteCooldownKey = (fromUserId: string, friendUserId: string, roomId: string) =>
    `dicey:room-invite-cd:${fromUserId}:${friendUserId}:${roomId}`;

const isDuplicateKeyError = (err: unknown): boolean =>
    Boolean(
        err &&
            typeof err === 'object' &&
            'code' in err &&
            (err as { code?: unknown }).code === 11000,
    );

const toSummary = (doc: {
    _id: mongoose.Types.ObjectId | string;
    name: string;
    username?: string;
}): FriendUserSummary => ({
    id: String(doc._id),
    name: doc.name,
    ...(doc.username ? { username: doc.username } : {}),
});

const publishUserEvent = async (targetUserId: string, payload: Record<string, unknown>) => {
    if (!redisClient.isReady) return;
    try {
        await redisClient.publish(
            'dicey:realtime',
            JSON.stringify({
                ...payload,
                targetUserId,
            }),
        );
    } catch {
        // Non-fatal: client also refreshes via HTTP
    }
};

const resolveExistingFriendship = async (
    existing: IFriendshipDocument,
    fromUserId: string,
    targetId: string,
): Promise<{ status: 'accepted'; friendshipId: string }> => {
    if (existing.status === 'accepted') {
        throw new AppError('You are already friends.', 409, 'ALREADY_FRIENDS');
    }
    // If the other user already sent us a request, accept it immediately!
    if (String(existing.recipient) === fromUserId) {
        existing.status = 'accepted';
        await existing.save();
        await Promise.all([
            publishUserEvent(targetId, { type: 'friends:updated' }),
            publishUserEvent(fromUserId, { type: 'friends:updated' }),
        ]);
        return { status: 'accepted', friendshipId: String(existing._id) };
    }
    throw new AppError('Friend request already sent.', 409, 'REQUEST_ALREADY_SENT');
};

const loadPendingInvites = async (userId: string): Promise<RoomInviteEntry[]> => {
    if (!redisClient.isReady) return [];
    try {
        const raw = await redisClient.hGetAll(roomInvitesKey(userId));
        const now = Date.now();
        const candidates: Array<{ fieldId: string; invite: RoomInviteEntry }> = [];
        const staleIds: string[] = [];

        for (const [id, val] of Object.entries(raw)) {
            try {
                const parsed = JSON.parse(val) as RoomInviteEntry;
                const createdAtMs = Date.parse(parsed?.createdAt ?? '');
                const ageMs = now - createdAtMs;
                if (
                    !parsed ||
                    !parsed.roomId ||
                    !parsed.roomCode ||
                    Number.isNaN(createdAtMs) ||
                    ageMs > INVITE_TTL_SECONDS * 1000
                ) {
                    staleIds.push(id);
                } else {
                    candidates.push({ fieldId: id, invite: parsed });
                }
            } catch {
                staleIds.push(id);
            }
        }

        const invites: RoomInviteEntry[] = [];
        if (candidates.length > 0) {
            const roomKeys = candidates.map((c) => `dicey:room:${c.invite.roomId}`);
            const roomValues = await redisClient.mGet(roomKeys);

            for (let i = 0; i < candidates.length; i += 1) {
                const { fieldId, invite } = candidates[i]!;
                const roomRaw = roomValues[i];
                if (!roomRaw) {
                    staleIds.push(fieldId);
                    continue;
                }
                try {
                    const roomDoc = JSON.parse(roomRaw) as {
                        status?: string;
                        players?: unknown[];
                        maxPlayers?: number;
                    };
                    const isWaiting = roomDoc.status === 'waiting';
                    const playersCount = Array.isArray(roomDoc.players)
                        ? roomDoc.players.length
                        : Number.POSITIVE_INFINITY;
                    const maxPlayers =
                        typeof roomDoc.maxPlayers === 'number' ? roomDoc.maxPlayers : 0;

                    if (!isWaiting || playersCount >= maxPlayers) {
                        staleIds.push(fieldId);
                    } else {
                        invites.push(invite);
                    }
                } catch {
                    staleIds.push(fieldId);
                }
            }
        }

        if (staleIds.length > 0) {
            await redisClient.hDel(roomInvitesKey(userId), staleIds).catch(() => {});
        }

        return invites.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    } catch {
        return [];
    }
};

class FriendsService {
    async getOverview(userId: string): Promise<{
        friends: FriendEntry[];
        incomingRequests: FriendRequestEntry[];
        outgoingRequests: FriendRequestEntry[];
        roomInvites: RoomInviteEntry[];
    }> {
        const userObjectId = new mongoose.Types.ObjectId(userId);
        const docs = await Friendship.find({
            $or: [{ requester: userObjectId }, { recipient: userObjectId }],
        })
            .populate('requester', 'name username isActive')
            .populate('recipient', 'name username isActive')
            .sort({ updatedAt: -1 })
            .limit(MAX_FRIENDSHIPS_OVERVIEW)
            .lean();

        const friends: FriendEntry[] = [];
        const incomingRequests: FriendRequestEntry[] = [];
        const outgoingRequests: FriendRequestEntry[] = [];

        for (const doc of docs) {
            const reqUser = doc.requester as unknown as {
                _id: mongoose.Types.ObjectId;
                name: string;
                username?: string;
                isActive?: boolean;
            } | null;
            const recUser = doc.recipient as unknown as {
                _id: mongoose.Types.ObjectId;
                name: string;
                username?: string;
                isActive?: boolean;
            } | null;

            if (!reqUser || !recUser) continue;
            const isRequester = String(reqUser._id) === userId;
            const other = isRequester ? recUser : reqUser;
            if (other.isActive === false) continue;

            if (doc.status === 'accepted') {
                friends.push({
                    ...toSummary(other),
                    friendshipId: String(doc._id),
                    since: new Date(doc.updatedAt).toISOString(),
                });
            } else if (isRequester) {
                outgoingRequests.push({
                    id: String(doc._id),
                    user: toSummary(other),
                    createdAt: new Date(doc.createdAt).toISOString(),
                });
            } else {
                incomingRequests.push({
                    id: String(doc._id),
                    user: toSummary(other),
                    createdAt: new Date(doc.createdAt).toISOString(),
                });
            }
        }

        const roomInvites = await loadPendingInvites(userId);
        return { friends, incomingRequests, outgoingRequests, roomInvites };
    }

    async searchUsers(userId: string, rawQuery: string): Promise<UserSearchResult[]> {
        const clean = rawQuery.trim().replace(/^@+/, '').slice(0, MAX_SEARCH_QUERY_LENGTH);
        if (clean.length < 2) return [];

        const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const regex = new RegExp(`^${escaped}`, 'i');

        const candidates = await User.find({
            _id: { $ne: new mongoose.Types.ObjectId(userId) },
            isActive: true,
            $or: [{ username: regex }, { name: regex }],
        })
            .select('name username')
            .limit(12)
            .lean();

        if (candidates.length === 0) return [];

        const pairKeys = candidates.map((c) => makeFriendPairKey(userId, String(c._id)));
        const existing = await Friendship.find({ pairKey: { $in: pairKeys } }).lean();
        const byPair = new Map(existing.map((f) => [f.pairKey, f]));

        return candidates.map((c) => {
            const cid = String(c._id);
            const rel = byPair.get(makeFriendPairKey(userId, cid));
            if (!rel) {
                return { ...toSummary(c), relation: 'none' };
            }
            if (rel.status === 'accepted') {
                return { ...toSummary(c), relation: 'friends', requestId: String(rel._id) };
            }
            const isOutgoing = String(rel.requester) === userId;
            return {
                ...toSummary(c),
                relation: isOutgoing ? 'outgoing' : 'incoming',
                requestId: String(rel._id),
            };
        });
    }

    async sendFriendRequest(
        fromUserId: string,
        input: { targetUserId?: string; username?: string },
    ): Promise<{ status: 'pending' | 'accepted'; friendshipId: string }> {
        let targetUser = null;
        if (input.targetUserId) {
            if (!mongoose.isValidObjectId(input.targetUserId)) {
                throw new AppError('Invalid target user.', 400, 'INVALID_TARGET_USER');
            }
            targetUser = await User.findOne({ _id: input.targetUserId, isActive: true })
                .select('name username')
                .lean();
        } else if (input.username) {
            const normalized = input.username.trim().replace(/^@+/, '').toLowerCase();
            if (!normalized) {
                throw new AppError('Username is required.', 400, 'INVALID_USERNAME');
            }
            targetUser = await User.findOne({ username: normalized, isActive: true })
                .select('name username')
                .lean();
        } else {
            throw new AppError('Provide a username or user ID.', 400, 'MISSING_TARGET');
        }

        if (!targetUser) {
            throw new AppError('Player not found.', 404, 'USER_NOT_FOUND');
        }

        const targetId = String(targetUser._id);
        if (targetId === fromUserId) {
            throw new AppError('You cannot add yourself as a friend.', 400, 'SELF_FRIEND_REQUEST');
        }

        const pairKey = makeFriendPairKey(fromUserId, targetId);
        const existing = await Friendship.findOne({ pairKey });

        if (existing) {
            return resolveExistingFriendship(existing, fromUserId, targetId);
        }

        try {
            const created = await Friendship.create({
                requester: new mongoose.Types.ObjectId(fromUserId),
                recipient: new mongoose.Types.ObjectId(targetId),
                pairKey,
                status: 'pending',
            });

            await publishUserEvent(targetId, { type: 'friends:updated' });
            return { status: 'pending', friendshipId: String(created._id) };
        } catch (err) {
            if (isDuplicateKeyError(err)) {
                const raced = await Friendship.findOne({ pairKey });
                if (raced) {
                    return resolveExistingFriendship(raced, fromUserId, targetId);
                }
                throw new AppError(
                    'Friend request already exists. Please try again.',
                    409,
                    'REQUEST_CONFLICT',
                );
            }
            throw err;
        }
    }

    async acceptFriendRequest(userId: string, requestId: string): Promise<void> {
        if (!mongoose.isValidObjectId(requestId)) {
            throw new AppError('Invalid friend request.', 400, 'INVALID_REQUEST_ID');
        }
        const doc = await Friendship.findOne({
            _id: requestId,
            recipient: new mongoose.Types.ObjectId(userId),
            status: 'pending',
        });
        if (!doc) {
            throw new AppError('Friend request not found.', 404, 'REQUEST_NOT_FOUND');
        }
        doc.status = 'accepted';
        await doc.save();

        const otherId = String(doc.requester);
        await Promise.all([
            publishUserEvent(otherId, { type: 'friends:updated' }),
            publishUserEvent(userId, { type: 'friends:updated' }),
        ]);
    }

    async deleteFriendRequest(userId: string, requestId: string): Promise<void> {
        if (!mongoose.isValidObjectId(requestId)) {
            throw new AppError('Invalid friend request.', 400, 'INVALID_REQUEST_ID');
        }
        const userObj = new mongoose.Types.ObjectId(userId);
        const doc = await Friendship.findOneAndDelete({
            _id: requestId,
            status: 'pending',
            $or: [{ requester: userObj }, { recipient: userObj }],
        });
        if (!doc) {
            throw new AppError('Friend request not found.', 404, 'REQUEST_NOT_FOUND');
        }
        const otherId = String(doc.requester) === userId ? String(doc.recipient) : String(doc.requester);
        await publishUserEvent(otherId, { type: 'friends:updated' });
    }

    async removeFriend(userId: string, friendUserId: string): Promise<void> {
        if (!mongoose.isValidObjectId(friendUserId)) {
            throw new AppError('Invalid friend ID.', 400, 'INVALID_FRIEND_ID');
        }
        const pairKey = makeFriendPairKey(userId, friendUserId);
        const deleted = await Friendship.findOneAndDelete({ pairKey, status: 'accepted' });
        if (!deleted) {
            throw new AppError('Friendship not found.', 404, 'FRIENDSHIP_NOT_FOUND');
        }
        await publishUserEvent(friendUserId, { type: 'friends:updated' });
    }

    async sendRoomInvite(
        fromUserId: string,
        roomId: string,
        friendUserId: string,
    ): Promise<RoomInviteEntry> {
        if (!mongoose.isValidObjectId(friendUserId)) {
            throw new AppError('Invalid friend ID.', 400, 'INVALID_FRIEND_ID');
        }
        if (friendUserId === fromUserId) {
            throw new AppError('You cannot invite yourself.', 400, 'SELF_INVITE');
        }
        if (!redisClient.isReady) {
            throw new AppError('Room invites are temporarily unavailable.', 503, 'SERVICE_UNAVAILABLE');
        }

        const pairKey = makeFriendPairKey(fromUserId, friendUserId);
        const [friendship, targetFriend] = await Promise.all([
            Friendship.findOne({ pairKey, status: 'accepted' }).lean(),
            User.findOne({ _id: friendUserId, isActive: true }).select('_id').lean(),
        ]);
        if (!friendship) {
            throw new AppError('You can only invite accepted friends.', 403, 'NOT_FRIENDS');
        }
        if (!targetFriend) {
            throw new AppError('Player not found.', 404, 'USER_NOT_FOUND');
        }

        const room = await roomService.getRoomForMember(roomId, fromUserId);
        if (room.status !== 'waiting') {
            throw new AppError('Invites can only be sent from a waiting lobby.', 400, 'ROOM_NOT_WAITING');
        }
        if (room.players.some((p) => p.id === friendUserId)) {
            throw new AppError('Friend is already in this room.', 409, 'ALREADY_IN_ROOM');
        }
        if (room.players.length >= room.maxPlayers) {
            throw new AppError('This room is already full.', 409, 'ROOM_FULL');
        }

        const cooldownKey = roomInviteCooldownKey(fromUserId, friendUserId, room.id);
        const cooldownSet = await redisClient.set(cooldownKey, '1', {
            EX: INVITE_COOLDOWN_SECONDS,
            NX: true,
        });
        if (cooldownSet !== 'OK') {
            throw new AppError(
                'Please wait a moment before inviting this friend to the same room again.',
                429,
                'INVITE_COOLDOWN',
            );
        }

        const sender = await User.findById(fromUserId).select('name username').lean();
        const invite: RoomInviteEntry = {
            id: randomUUID(),
            roomId: room.id,
            roomCode: room.code,
            gameType: room.gameType ?? 'ludo',
            maxPlayers: room.maxPlayers,
            teamMode: Boolean(room.teamMode),
            tokensToWin: room.tokensToWin ?? 4,
            fromUserId,
            fromName: sender?.name ?? 'A friend',
            ...(sender?.username ? { fromUsername: sender.username } : {}),
            createdAt: new Date().toISOString(),
        };

        const key = roomInvitesKey(friendUserId);
        // Replace any previous invite from the same room to avoid spam
        const existing = await loadPendingInvites(friendUserId);
        const duplicateIdSet = new Set(
            existing.filter((item) => item.roomId === room.id).map((item) => item.id),
        );
        const remaining = existing.filter((item) => !duplicateIdSet.has(item.id));
        const idsToDelete = [...duplicateIdSet];

        if (remaining.length >= MAX_PENDING_INVITES) {
            const overflow = remaining.slice(MAX_PENDING_INVITES - 1);
            for (const item of overflow) {
                idsToDelete.push(item.id);
            }
        }

        if (idsToDelete.length > 0) {
            await redisClient.hDel(key, idsToDelete).catch(() => {});
        }

        await redisClient.hSet(key, invite.id, JSON.stringify(invite));
        await redisClient.expire(key, INVITE_TTL_SECONDS);

        await publishUserEvent(friendUserId, {
            type: 'room:invite',
            invite,
        });

        return invite;
    }

    async dismissRoomInvite(userId: string, inviteId: string): Promise<void> {
        if (!redisClient.isReady || !inviteId) return;
        await redisClient.hDel(roomInvitesKey(userId), inviteId).catch(() => {});
    }
}

export const friendsService = new FriendsService();
export default friendsService;
