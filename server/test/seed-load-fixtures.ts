import { randomBytes } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import connectDB from '../src/config/db.js';
import connectRedis, { redisClient } from '../src/config/redis.js';
import User from '../src/modules/auth/auth.model.js';
import { generateAccessToken } from '../src/modules/auth/utils/token.util.js';
import roomService from '../src/modules/rooms/room.service.js';

const users = Number(process.env.USERS ?? 100);
const output = process.env.FIXTURES;
const mongoUri = process.env.MONGO_URI ?? '';
const redisUrl = process.env.REDIS_URL ?? '';
if (process.env.NODE_ENV !== 'test' ||
    !/^mongodb:\/\/(localhost|127\.0\.0\.1):\d+\/dicey_load_test$/.test(mongoUri) ||
    !/^redis:\/\/(localhost|127\.0\.0\.1):\d+\/13$/.test(redisUrl)) {
    throw new Error('Use dedicated loopback MongoDB (dicey_load_test) and Redis (database 13) with NODE_ENV=test.');
}
if (!output || ![1, 100, 500, 1000].includes(users)) {
    throw new Error('Set FIXTURES to a new output file and USERS to 1, 100, 500 or 1000.');
}

try {
    await Promise.all([connectDB(mongoUri), connectRedis()]);
    await User.init();
    const runId = randomBytes(6).toString('hex');
    const password = await bcrypt.hash(randomBytes(32).toString('hex'), 12);
    const accounts = await User.insertMany(Array.from({ length: users }, (_, index) => ({
        name: 'Load Player ' + (index + 1),
        email: `load-${runId}-${index}@example.test`,
        password,
        isVerified: true,
    })));
    const fixtures: Array<{ userId: string; roomId: string; accessToken: string }> = [];

    for (let index = 0; index < accounts.length; index += 4) {
        const group = accounts.slice(index, index + 4);
        const owner = group[0];
        const room = await roomService.createRoom(
            { userId: owner.id, email: owner.email },
            { maxPlayers: 4, isPrivate: true },
        );
        for (const account of group) {
            const identity = { userId: account.id, email: account.email };
            if (account !== owner) await roomService.joinRoom(identity, room.code);
            fixtures.push({
                userId: account.id,
                roomId: room.id,
                accessToken: generateAccessToken({ ...identity, role: 'user', authVersion: 0 }),
            });
        }
    }
    await writeFile(output, JSON.stringify(fixtures), { flag: 'wx', mode: 0o600 });
    console.log(`Created ${fixtures.length} synthetic load sessions.`);
} finally {
    await Promise.allSettled([
        mongoose.disconnect(),
        redisClient.isOpen ? redisClient.close() : Promise.resolve(),
    ]);
}
