import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { ConflictError, ForbiddenError } from '../src/shared/errors/index.js';
import config from '../src/config/config.js';
import connectDB from '../src/config/db.js';
import connectRedis, { redisClient } from '../src/config/redis.js';
import MatchHistory from '../src/modules/matches/match-history.model.js';
import { roomChatArchiveKey } from '../src/modules/rooms/room.store.js';
import roomService, { roomChatKey, type RoomDocument } from '../src/modules/rooms/room.service.js';

const runTests = async (): Promise<void> => {
    if (config.isProduction) throw new Error('Refusing to run e2e tests in production mode.');

    const owner = { userId: 'room-test-owner', email: 'owner@example.test' };
    const guest = { userId: 'room-test-guest', email: 'guest@example.test' };
    const stranger = { userId: 'room-test-stranger', email: 'stranger@example.test' };

    let roomId = '';
    let roomCode = '';

    try {
        await Promise.all([connectRedis(), connectDB(config.mongoUri)]);
        await MatchHistory.init();
        let room = await roomService.createRoom(owner, { maxPlayers: 2, isPrivate: true });
        roomId = room.id;
        roomCode = room.code;
        assert.equal(room.status, 'waiting');
        assert.equal(room.players.length, 1);
        assert.equal(room.ownerId, owner.userId);

        room = await roomService.joinRoom(guest, room.code.toLowerCase());
        assert.equal(room.players.length, 2);
        assert.equal(room.players[1].id, guest.userId);
        assert.equal(room.players[0].color, 'red');
        assert.equal(room.players[1].color, 'yellow', '2-player rooms must seat players on opposite corners');

        // Test leaving lobby
        const leftRoom = await roomService.leaveRoom(room.id, guest.userId) as RoomDocument;
        assert.equal(leftRoom.players.length, 1, 'guest successfully leaves waiting lobby');
        assert.equal(leftRoom.players[0].id, owner.userId);

        // Rejoin guest
        room = await roomService.joinRoom(guest, room.code);
        assert.equal(room.players.length, 2);

        const duplicateJoin = await roomService.joinRoom(guest, room.code);
        assert.equal(duplicateJoin.players.length, 2, 'joining twice is idempotent');

        await assert.rejects(
            roomService.joinRoom(stranger, room.code),
            (error: unknown) => error instanceof ConflictError,
        );
        await assert.rejects(
            roomService.getRoomForMember(room.id, stranger.userId),
            (error: unknown) => error instanceof ForbiddenError,
        );
        await assert.rejects(
            roomService.startRoom(room.id, guest.userId),
            (error: unknown) => error instanceof ForbiddenError,
        );

        room = await roomService.startRoom(room.id, owner.userId);
        assert.equal(room.status, 'playing');
        assert.equal(room.game?.phase, 'awaiting_roll');
        assert.ok(room.startedAt);

        await assert.rejects(
            roomService.roll(room.id, owner.userId, room.revision - 1),
            (error: unknown) => error instanceof ConflictError,
        );

        // Concurrent roll attempts at the same revision: exactly one succeeds and one fails with ConflictError
        const concurrentRollRevision = room.revision;
        const firstActivePlayer = room.game!.players[room.game!.currentPlayerIndex];
        const [rollAttemptA, rollAttemptB] = await Promise.allSettled([
            roomService.roll(room.id, firstActivePlayer.id, concurrentRollRevision),
            roomService.roll(room.id, firstActivePlayer.id, concurrentRollRevision),
        ]);
        const fulfilledRolls = [rollAttemptA, rollAttemptB].filter((r) => r.status === 'fulfilled');
        const rejectedRolls = [rollAttemptA, rollAttemptB].filter((r) => r.status === 'rejected');
        assert.equal(fulfilledRolls.length, 1, 'CAS must allow only one concurrent roll at the same revision');
        assert.equal(rejectedRolls.length, 1, 'CAS must reject the competing concurrent roll with ConflictError');
        assert.ok(rejectedRolls[0].reason instanceof ConflictError);
        room = (fulfilledRolls[0] as PromiseFulfilledResult<RoomDocument>).value;

        let attempts = 0;
        while (room.game?.phase !== 'awaiting_move' && attempts < 80) {
            const activePlayer = room.game!.players[room.game!.currentPlayerIndex];
            room = await roomService.roll(room.id, activePlayer.id, room.revision);
            attempts += 1;
        }

        assert.equal(room.game?.phase, 'awaiting_move', 'a secure dice roll should eventually allow a token move');
        const activePlayer = room.game!.players[room.game!.currentPlayerIndex];
        const token = activePlayer.tokens.find((item) => item.progress === -1);
        assert.ok(token, 'a token in the yard should be available after rolling a six');

        // Concurrent move attempts at the same revision: exactly one succeeds and one is rejected by CAS
        const concurrentMoveRevision = room.revision;
        const [moveAttemptA, moveAttemptB] = await Promise.allSettled([
            roomService.move(room.id, activePlayer.id, token.id, concurrentMoveRevision),
            roomService.move(room.id, activePlayer.id, token.id, concurrentMoveRevision),
        ]);
        const fulfilledMoves = [moveAttemptA, moveAttemptB].filter((r) => r.status === 'fulfilled');
        const rejectedMoves = [moveAttemptA, moveAttemptB].filter((r) => r.status === 'rejected');
        assert.equal(fulfilledMoves.length, 1, 'CAS must allow only one concurrent move at the same revision');
        assert.equal(rejectedMoves.length, 1, 'CAS must reject the competing concurrent move');
        assert.ok(rejectedMoves[0].reason instanceof ConflictError);
        room = (fulfilledMoves[0] as PromiseFulfilledResult<RoomDocument>).value;
        const movedToken = room.game!.players
            .find((player) => player.id === activePlayer.id)!
            .tokens.find((item) => item.id === token.id);
        assert.equal(movedToken?.progress, 0);
        assert.ok(room.revision > 1);

        // Premature timeout call before turnExpiresAt must be rejected
        await assert.rejects(
            roomService.timeout(room.id, owner.userId, room.revision),
            (error: unknown) =>
                error instanceof Error &&
                'code' in error &&
                (error as { code?: string }).code === 'TURN_NOT_EXPIRED',
            'timeout() must reject calls before turnExpiresAt has elapsed',
        );

        // Test server-side turn deadline sweep (advances expired turn without client request)
        const currentBeforeTimeout = room.game!.currentPlayerIndex;
        const expiredRoom: RoomDocument = {
            ...room,
            game: {
                ...room.game!,
                phase: 'awaiting_roll',
                diceValue: null,
                turnExpiresAt: new Date(Date.now() - 5_000).toISOString(),
            },
        };
        await redisClient.set(`dicey:room:${room.id}`, JSON.stringify(expiredRoom), { EX: 3600 });
        await redisClient.zAdd('dicey:room:turn-deadlines', [{ score: Date.now() - 5_000, value: room.id }]);

        const swept = await roomService.sweepExpiredTurns();
        assert.ok(swept >= 1, 'server turn timeout worker must advance expired turn');
        room = await roomService.getRoomForMember(room.id, owner.userId);
        assert.notEqual(room.game!.currentPlayerIndex, currentBeforeTimeout, 'turn must advance to next player');

        // Seed ephemeral room chat and verify it is deleted when the match finishes
        await redisClient.rPush(
            roomChatKey(room.id),
            JSON.stringify({
                id: 'chat-test-1',
                roomId: room.id,
                senderId: owner.userId,
                senderName: 'Owner',
                senderColor: 'red',
                text: 'Good luck!',
                createdAt: new Date().toISOString(),
            }),
        );
        assert.equal(await redisClient.lLen(roomChatKey(room.id)), 1);

        // Test in-game surrender via leaveRoom
        const surrenderedRoom = await roomService.leaveRoom(room.id, guest.userId) as RoomDocument;
        assert.equal(surrenderedRoom.status, 'finished', 'in 2-player game, surrender concludes match');
        assert.equal(surrenderedRoom.game?.winnerId, owner.userId);
        assert.equal(
            await redisClient.exists(roomChatKey(room.id)),
            0,
            'ephemeral room chat must be cleared when match finishes',
        );
        assert.equal(await redisClient.lLen(roomChatArchiveKey(room.id)), 1);
        const recordedMatch = await MatchHistory.findOne({ roomId: room.id }).lean();
        assert.equal(recordedMatch?.winnerId, owner.userId, 'the winning player must be persisted');
        assert.ok(!(await redisClient.sIsMember('dicey:match-history:pending', room.id)));

        console.log('Room integration tests passed.');
    } finally {
        try {
            if (roomId) {
                await Promise.all([
                    MatchHistory.deleteOne({ roomId }),
                    redisClient.del([
                        'dicey:room:' + roomId,
                        'dicey:room-code:' + roomCode,
                        roomChatKey(roomId),
                        roomChatArchiveKey(roomId),
                    ]),
                ]);
            }
        } finally {
            await Promise.allSettled([
                mongoose.disconnect(),
                redisClient.isOpen ? redisClient.quit() : Promise.resolve(),
            ]);
        }
    }
};

runTests().catch((error: unknown) => {
    console.error('Room integration tests failed:', error);
    process.exitCode = 1;
});
