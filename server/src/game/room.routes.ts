import { randomInt, randomUUID } from 'node:crypto';
import { Router, type Request, type Response, type NextFunction, type RequestHandler } from 'express';
import { authenticate } from '../auth/middlewares/authenticate.middleware.js';\nimport { rateLimiter } from '../auth/middlewares/rate-limiter.middleware.js';
import User from '../auth/auth.model.js';
import { redisClient } from '../config/redis.js';
import { chooseBotMove } from './bot.js';
import { createGame, moveToken, rollDice } from './engine.js';
import type { GameState, PlayerColor, PlayerSetup } from './types.js';

type RoomSeat = {
  userId: string | null;
  displayName: string;
  playerId: number;
  color: PlayerColor;
  isBot: boolean;
};

type RoomRecord = {
  code: string;
  hostUserId: string;
  capacity: 2 | 3 | 4;
  status: 'waiting' | 'active';
  seats: RoomSeat[];
  game: GameState | null;
  createdAt: string;
};

class RoomError extends Error {
  constructor(public readonly status: number, message: string, public readonly code: string) {
    super(message);
  }
}

const router = Router();
const ROOM_TTL_SECONDS = 6 * 60 * 60;
const colors: PlayerColor[] = ['red', 'green', 'blue', 'yellow'];
const roomKey = (code: string) => `dicey:room:${code}`;

const sendError = (res: Response, error: unknown): void => {
  if (error instanceof RoomError) {
    res.status(error.status).json({ success: false, message: error.message, code: error.code });
    return;
  }
  console.error('Game room error:', error);
  res.status(500).json({ success: false, message: 'Game room operation failed', code: 'GAME_ROOM_ERROR' });
};

const handle = (fn: RequestHandler): RequestHandler => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch((error: unknown) => {
    if (error instanceof RoomError) sendError(res, error);
    else next(error);
  });
};

async function withRoomLock<T>(code: string, operation: () => Promise<T>): Promise<T> {
  const key = `dicey:room:lock:${code}`;
  const token = randomUUID();
  const acquired = await redisClient.set(key, token, { NX: true, PX: 15000 });
  if (acquired !== 'OK') throw new RoomError(409, 'Room is busy. Retry the action.', 'ROOM_BUSY');
  try {
    return await operation();
  } finally {
    await redisClient.eval(
      "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end",
      { keys: [key], arguments: [token] },
    );
  }
}

async function loadRoom(code: string): Promise<RoomRecord> {
  const raw = await redisClient.get(roomKey(code));
  if (!raw) throw new RoomError(404, 'Room not found or expired.', 'ROOM_NOT_FOUND');
  return JSON.parse(raw) as RoomRecord;
}

async function saveRoom(room: RoomRecord): Promise<void> {
  await redisClient.set(roomKey(room.code), JSON.stringify(room), { EX: ROOM_TTL_SECONDS });
}

function requireUserId(req: Request): string {
  const userId = req.user?.userId;
  if (!userId) throw new RoomError(401, 'Authentication required.', 'AUTH_REQUIRED');
  return userId;
}

function requireMember(room: RoomRecord, userId: string): RoomSeat {
  const seat = room.seats.find((item) => item.userId === userId);
  if (!seat) throw new RoomError(403, 'You are not a member of this room.', 'ROOM_FORBIDDEN');
  return seat;
}

function runBotTurns(game: GameState): { game: GameState; events: unknown[] } {
  const events: unknown[] = [];
  for (let count = 0; count < 24 && game.status === 'active'; count += 1) {
    const player = game.players[game.currentPlayerIndex];
    if (!player?.isBot) break;
    if (game.phase === 'roll') {
      const result = rollDice(game, player.id);
      game = result.state;
      events.push(...result.events);
      if (result.error) break;
      continue;
    }
    if (game.phase === 'move') {
      const decision = chooseBotMove(game);
      if (!decision) break;
      const result = moveToken(game, player.id, decision.tokenId);
      game = result.state;
      events.push(...result.events);
      if (result.error) break;
      continue;
    }
    break;
  }
  return { game, events };
}

router.use(\n  authenticate,\n  rateLimiter({\n    prefix: 'ratelimit:game-room',\n    maxRequests: 180,\n    windowSeconds: 60,\n    keyGenerator: (req) => req.user?.userId || req.ip || 'unknown',\n  }),\n);

router.post('/', handle(async (req, res) => {
  const userId = requireUserId(req);
  const capacity = Number(req.body?.capacity);
  if (![2, 3, 4].includes(capacity)) {
    throw new RoomError(400, 'Room capacity must be 2, 3, or 4.', 'INVALID_CAPACITY');
  }

  const user = await User.findById(userId).select('name');
  if (!user) throw new RoomError(401, 'Account not found.', 'USER_NOT_FOUND');

  let room: RoomRecord | null = null;
  for (let attempt = 0; attempt < 10 && !room; attempt += 1) {
    const code = String(randomInt(100000, 1000000));
    const candidate: RoomRecord = {
      code,
      hostUserId: userId,
      capacity: capacity as 2 | 3 | 4,
      status: 'waiting',
      seats: [{ userId, displayName: user.name, playerId: 0, color: colors[0], isBot: false }],
      game: null,
      createdAt: new Date().toISOString(),
    };
    const created = await redisClient.set(roomKey(code), JSON.stringify(candidate), { NX: true, EX: ROOM_TTL_SECONDS });
    if (created === 'OK') room = candidate;
  }
  if (!room) throw new RoomError(503, 'Could not allocate a room. Try again.', 'ROOM_ALLOCATION_FAILED');
  res.status(201).json({ success: true, data: { room } });
}));

router.post('/:code/join', handle(async (req, res) => {
  const userId = requireUserId(req);
  const code = String(req.params.code || '').trim();
  if (!/^\d{6}$/.test(code)) throw new RoomError(400, 'Room code must contain six digits.', 'INVALID_ROOM_CODE');

  const result = await withRoomLock(code, async () => {
    const room = await loadRoom(code);
    if (room.status !== 'waiting') throw new RoomError(409, 'This game has already started.', 'ROOM_ALREADY_STARTED');
    if (room.seats.some((seat) => seat.userId === userId)) return room;
    if (room.seats.length >= room.capacity) throw new RoomError(409, 'Room is full.', 'ROOM_FULL');

    const user = await User.findById(userId).select('name');
    if (!user) throw new RoomError(401, 'Account not found.', 'USER_NOT_FOUND');
    const playerId = room.seats.length;
    room.seats.push({
      userId, displayName: user.name, playerId, color: colors[playerId], isBot: false,
    });
    await saveRoom(room);
    return room;
  });
  res.json({ success: true, data: { room: result } });
}));

router.post('/:code/start', handle(async (req, res) => {
  const userId = requireUserId(req);
  const code = String(req.params.code || '').trim();
  const result = await withRoomLock(code, async () => {
    const room = await loadRoom(code);
    if (room.hostUserId !== userId) throw new RoomError(403, 'Only the room host can start the game.', 'HOST_REQUIRED');
    if (room.status !== 'waiting') throw new RoomError(409, 'Game has already started.', 'ROOM_ALREADY_STARTED');

    const useBots = req.body?.useBots === true;
    const seats = room.seats.map((seat) => ({ ...seat }));
    if (useBots) {
      while (seats.length < room.capacity) {
        const playerId = seats.length;
        seats.push({
          userId: null, displayName: `Bot ${playerId}`, playerId,
          color: colors[playerId], isBot: true,
        });
      }
    }
    if (seats.length < 2) throw new RoomError(400, 'At least two players are required. Add a bot or invite another player.', 'NOT_ENOUGH_PLAYERS');

    const setup: PlayerSetup[] = seats.map((seat) => ({
      id: seat.playerId, displayName: seat.displayName, color: seat.color, isBot: seat.isBot,
    }));
    room.seats = seats;
    room.game = createGame(randomUUID(), setup);
    room.status = 'active';
    await saveRoom(room);

    const botResult = runBotTurns(room.game);
    room.game = botResult.game;
    if (room.game.status === 'finished') {
      await redisClient.del(roomKey(code));
      return { room, events: botResult.events, roomClosed: true };
    }
    await saveRoom(room);
    return { room, events: botResult.events, roomClosed: false };
  });
  res.json({ success: true, data: result });
}));

router.get('/:code', handle(async (req, res) => {
  const userId = requireUserId(req);
  const code = String(req.params.code || '').trim();
  const room = await loadRoom(code);
  requireMember(room, userId);
  res.json({ success: true, data: { room } });
}));

router.post('/:code/roll', handle(async (req, res) => {
  const userId = requireUserId(req);
  const code = String(req.params.code || '').trim();
  const result = await withRoomLock(code, async () => {
    const room = await loadRoom(code);
    if (room.status !== 'active' || !room.game) throw new RoomError(409, 'Game is not active.', 'GAME_NOT_ACTIVE');
    const seat = requireMember(room, userId);
    const rolled = rollDice(room.game, seat.playerId);
    if (rolled.error) throw new RoomError(409, `Dice roll rejected: ${rolled.error}`, rolled.error);
    let game = rolled.state;
    const events: unknown[] = [...rolled.events];
    if (game.status === 'active') {
      const botResult = runBotTurns(game);
      game = botResult.game;
      events.push(...botResult.events);
    }
    room.game = game;
    if (game.status === 'finished') {
      await redisClient.del(roomKey(code));
      return { game, events, roomClosed: true };
    }
    await saveRoom(room);
    return { game, events, roomClosed: false };
  });
  res.json({ success: true, data: result });
}));

router.post('/:code/move', handle(async (req, res) => {
  const userId = requireUserId(req);
  const code = String(req.params.code || '').trim();
  const tokenId = Number(req.body?.tokenId);
  if (!Number.isInteger(tokenId) || tokenId < 0 || tokenId > 3) {
    throw new RoomError(400, 'Token ID must be between 0 and 3.', 'INVALID_TOKEN_ID');
  }
  const result = await withRoomLock(code, async () => {
    const room = await loadRoom(code);
    if (room.status !== 'active' || !room.game) throw new RoomError(409, 'Game is not active.', 'GAME_NOT_ACTIVE');
    const seat = requireMember(room, userId);
    const moved = moveToken(room.game, seat.playerId, tokenId);
    if (moved.error) throw new RoomError(409, `Move rejected: ${moved.error}`, moved.error);
    let game = moved.state;
    const events: unknown[] = [...moved.events];
    if (game.status === 'active') {
      const botResult = runBotTurns(game);
      game = botResult.game;
      events.push(...botResult.events);
    }
    room.game = game;
    if (game.status === 'finished') {
      await redisClient.del(roomKey(code));
      return { game, events, roomClosed: true };
    }
    await saveRoom(room);
    return { game, events, roomClosed: false };
  });
  res.json({ success: true, data: result });
}));

router.delete('/:code', handle(async (req, res) => {
  const userId = requireUserId(req);
  const code = String(req.params.code || '').trim();
  await withRoomLock(code, async () => {
    const room = await loadRoom(code);
    if (room.hostUserId !== userId) throw new RoomError(403, 'Only the room host can close it.', 'HOST_REQUIRED');
    await redisClient.del(roomKey(code));
  });
  res.json({ success: true, message: 'Room closed.' });
}));

export default router;
