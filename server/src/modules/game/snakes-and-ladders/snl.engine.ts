import { randomUUID } from 'node:crypto';
import {
  GameRuleError,
  type CreateGameOptions,
  type EngineResult,
  type GameEvent,
  type GamePlayer,
  type GameState,
  type PlayerInput,
  type SnlEntryRule,
} from '../shared/index.js';
import { DEFAULT_SNL_CONFIG, type SnlConfig } from './snl.constants.js';

const TOKENS_PER_PLAYER = 1;

const cloneState = (state: GameState): GameState => ({
  ...state,
  players: state.players.map((player) => ({
    ...player,
    tokens: player.tokens.map((token) => ({ ...token })),
  })),
  lastRoll: state.lastRoll ? { ...state.lastRoll } : null,
  lastSnlMove: state.lastSnlMove ? { ...state.lastSnlMove } : null,
});

const currentPlayer = (state: GameState): GamePlayer => {
  const player = state.players[state.currentPlayerIndex];
  if (!player) {
    throw new GameRuleError('Game state has an invalid current player index.', 'INVALID_STATE');
  }
  return player;
};

const calculateTurnExpiry = (config: SnlConfig): string =>
  new Date(Date.now() + config.turnTimeoutSeconds * 1000).toISOString();

const nextActivePlayerIndex = (state: GameState): number => {
  for (let offset = 1; offset <= state.players.length; offset += 1) {
    const index = (state.currentPlayerIndex + offset) % state.players.length;
    if (state.players[index].finishRank === null) return index;
  }
  return state.currentPlayerIndex;
};

const advanceTurn = (
  state: GameState,
  events: GameEvent[],
  config: SnlConfig = DEFAULT_SNL_CONFIG,
): void => {
  state.currentPlayerIndex = nextActivePlayerIndex(state);
  state.phase = 'awaiting_roll';
  state.diceValue = null;
  state.consecutiveSixes = 0;
  state.turnExpiresAt = calculateTurnExpiry(config);
  events.push({ type: 'turn_changed', playerId: currentPlayer(state).id });
};

const assertSnlState = (state: GameState, config: SnlConfig): void => {
  if (
    !state ||
    typeof state.id !== 'string' ||
    !state.id ||
    state.gameType !== 'snakes_and_ladders' ||
    !['awaiting_roll', 'finished'].includes(state.phase) ||
    !Array.isArray(state.players) ||
    state.players.length < 2 ||
    state.players.length > 4 ||
    !Number.isInteger(state.currentPlayerIndex) ||
    state.currentPlayerIndex < 0 ||
    state.currentPlayerIndex >= state.players.length ||
    !Number.isInteger(state.revision) ||
    state.revision < 0 ||
    !Number.isInteger(state.consecutiveSixes) ||
    state.consecutiveSixes < 0
  ) {
    throw new GameRuleError('Snakes & Ladders game state is malformed.', 'INVALID_STATE');
  }

  for (const player of state.players) {
    if (
      !player.id ||
      !player.name ||
      !Array.isArray(player.tokens) ||
      player.tokens.length !== TOKENS_PER_PLAYER ||
      !['red', 'green', 'yellow', 'blue'].includes(player.color)
    ) {
      throw new GameRuleError('Snakes & Ladders player data is malformed.', 'INVALID_STATE');
    }
    const token = player.tokens[0];
    if (!token.id || !Number.isInteger(token.progress) || token.progress < 0 || token.progress > config.boardSize) {
      throw new GameRuleError('Snakes & Ladders token progress is malformed.', 'INVALID_STATE');
    }
  }

  if (state.phase === 'awaiting_roll' && state.players[state.currentPlayerIndex].finishRank !== null) {
    throw new GameRuleError('Current player has already finished or forfeited.', 'INVALID_STATE');
  }
};

export const createSnlGame = (
  players: PlayerInput[],
  id = randomUUID(),
  config: SnlConfig = DEFAULT_SNL_CONFIG,
  options: CreateGameOptions = {},
): GameState => {
  if (!Array.isArray(players) || players.length < 2 || players.length > 4) {
    throw new GameRuleError('A Snakes & Ladders game requires 2 to 4 players.', 'INVALID_PLAYER_COUNT');
  }
  if (
    players.some(
      (player) =>
        !player ||
        typeof player.id !== 'string' ||
        !player.id.trim() ||
        typeof player.name !== 'string' ||
        !player.name.trim() ||
        !['red', 'green', 'yellow', 'blue'].includes(player.color),
    )
  ) {
    throw new GameRuleError('Every player must have a valid ID, name and color.', 'INVALID_PLAYER');
  }
  if (new Set(players.map((p) => p.id)).size !== players.length) {
    throw new GameRuleError('Player IDs must be unique.', 'DUPLICATE_PLAYER');
  }
  if (new Set(players.map((p) => p.color)).size !== players.length) {
    throw new GameRuleError('Player colors must be unique.', 'DUPLICATE_COLOR');
  }

  const snlEntryRule: SnlEntryRule = options.snlEntryRule === 'open_on_six' ? 'open_on_six' : 'classic';

  return {
    id,
    gameType: 'snakes_and_ladders',
    players: players.map((player) => ({
      ...player,
      name: player.name.trim(),
      tokens: [
        {
          id: `${player.id}:token:1`,
          progress: 0,
        },
      ],
      finishRank: null,
    })),
    currentPlayerIndex: 0,
    phase: 'awaiting_roll',
    diceValue: null,
    lastRoll: null,
    lastSnlMove: null,
    consecutiveSixes: 0,
    winnerId: null,
    winnerTeamId: null,
    teamMode: false,
    tokensToWin: 1,
    snlEntryRule,
    revision: 0,
    turnExpiresAt: calculateTurnExpiry(config),
  };
};

export const rollSnlDice = (
  state: GameState,
  playerId: string,
  diceValue: number,
  config: SnlConfig = DEFAULT_SNL_CONFIG,
): EngineResult => {
  assertSnlState(state, config);
  if (state.phase === 'finished') {
    throw new GameRuleError('Game is already finished.', 'GAME_FINISHED');
  }
  if (state.phase !== 'awaiting_roll') {
    throw new GameRuleError('Dice cannot be rolled right now.', 'INVALID_PHASE');
  }
  if (!Number.isInteger(diceValue) || diceValue < 1 || diceValue > 6) {
    throw new GameRuleError('Dice value must be an integer from 1 to 6.', 'INVALID_DICE');
  }

  const active = currentPlayer(state);
  if (active.id !== playerId) {
    throw new GameRuleError('It is not your turn.', 'NOT_YOUR_TURN');
  }

  const next = cloneState(state);
  const nextActive = currentPlayer(next);
  const token = nextActive.tokens[0];
  const rollId = (next.lastRoll?.rollId ?? 0) + 1;
  const events: GameEvent[] = [{ type: 'dice_rolled', playerId, value: diceValue }];

  nextActive.consecutiveTimeouts = 0;
  next.lastRoll = {
    playerId,
    color: nextActive.color,
    value: diceValue,
    rollId,
  };

  // Three consecutive sixes forfeit the 3rd roll and pass the turn
  const consecutiveSixes = diceValue === 6 ? next.consecutiveSixes + 1 : 0;
  if (config.threeSixesForfeit && consecutiveSixes >= 3) {
    next.lastSnlMove = {
      playerId,
      tokenId: token.id,
      from: token.progress,
      steppedTo: token.progress,
      finalTo: token.progress,
      trigger: 'forfeit',
      rollId,
    };
    advanceTurn(next, events, config);
    next.revision += 1;
    return { state: next, events };
  }

  const from = token.progress;
  const entryRule: SnlEntryRule = next.snlEntryRule === 'open_on_six' ? 'open_on_six' : 'classic';

  // Strict entry rule: if at 0, only 1 or 6 enters Square 1
  if (from === 0 && entryRule === 'open_on_six') {
    if (diceValue !== 1 && diceValue !== 6) {
      next.lastSnlMove = {
        playerId,
        tokenId: token.id,
        from: 0,
        steppedTo: 0,
        finalTo: 0,
        trigger: 'locked',
        rollId,
      };
      advanceTurn(next, events, config);
      next.revision += 1;
      return { state: next, events };
    }

    // Enter Square 1
    token.progress = 1;
    events.push({ type: 'token_moved', playerId, tokenId: token.id, from: 0, to: 1 });
    next.lastSnlMove = {
      playerId,
      tokenId: token.id,
      from: 0,
      steppedTo: 1,
      finalTo: 1,
      trigger: 'none',
      rollId,
    };

    if (diceValue === 6 && config.extraTurnOnSix) {
      next.consecutiveSixes = consecutiveSixes;
      next.phase = 'awaiting_roll';
      next.diceValue = null;
      next.turnExpiresAt = calculateTurnExpiry(config);
    } else {
      advanceTurn(next, events, config);
    }
    next.revision += 1;
    return { state: next, events };
  }

  // Standard step forward (classic entry moves 0 -> diceValue directly)
  const target = from + diceValue;

  // Exact roll required to land on boardSize; overshoot never grants a bonus turn
  if (target > config.boardSize) {
    next.lastSnlMove = {
      playerId,
      tokenId: token.id,
      from,
      steppedTo: from,
      finalTo: from,
      trigger: 'overshoot',
      rollId,
    };
    advanceTurn(next, events, config);
    next.revision += 1;
    return { state: next, events };
  }

  let finalSquare = target;
  let trigger: 'none' | 'ladder' | 'snake' = 'none';

  if (config.ladders[target] !== undefined) {
    finalSquare = config.ladders[target];
    trigger = 'ladder';
  } else if (config.snakes[target] !== undefined) {
    finalSquare = config.snakes[target];
    trigger = 'snake';
  }

  token.progress = finalSquare;
  events.push({ type: 'token_moved', playerId, tokenId: token.id, from, to: target });
  if (trigger === 'ladder') {
    events.push({ type: 'ladder_climbed', playerId, tokenId: token.id, from: target, to: finalSquare });
  } else if (trigger === 'snake') {
    events.push({ type: 'snake_bitten', playerId, tokenId: token.id, from: target, to: finalSquare });
  }

  next.lastSnlMove = {
    playerId,
    tokenId: token.id,
    from,
    steppedTo: target,
    finalTo: finalSquare,
    trigger,
    rollId,
  };

  // Check win condition (exact 100)
  if (finalSquare >= config.boardSize) {
    nextActive.finishRank = 1;
    next.winnerId = nextActive.id;
    next.phase = 'finished';
    next.diceValue = null;
    next.consecutiveSixes = 0;
    next.turnExpiresAt = null;
    events.push({ type: 'token_finished', playerId, tokenId: token.id });
    events.push({ type: 'game_finished', winnerId: nextActive.id });
    next.revision += 1;
    return { state: next, events };
  }

  if (diceValue === 6 && config.extraTurnOnSix) {
    next.consecutiveSixes = consecutiveSixes;
    next.phase = 'awaiting_roll';
    next.diceValue = null;
    next.turnExpiresAt = calculateTurnExpiry(config);
  } else {
    advanceTurn(next, events, config);
  }

  next.revision += 1;
  return { state: next, events };
};

export const handleSnlTurnTimeout = (
  state: GameState,
  now: Date = new Date(),
  config: SnlConfig = DEFAULT_SNL_CONFIG,
): EngineResult => {
  assertSnlState(state, config);
  if (state.phase === 'finished') {
    throw new GameRuleError('Game is already finished.', 'GAME_FINISHED');
  }

  const expiresMs = state.turnExpiresAt ? Date.parse(state.turnExpiresAt) : NaN;
  if (!Number.isFinite(expiresMs) || expiresMs > now.getTime()) {
    throw new GameRuleError('The current turn has not expired yet.', 'TURN_NOT_EXPIRED');
  }

  const next = cloneState(state);
  const events: GameEvent[] = [];
  const active = currentPlayer(next);
  active.consecutiveTimeouts = (active.consecutiveTimeouts ?? 0) + 1;

  if (active.consecutiveTimeouts >= config.maxConsecutiveTimeouts) {
    return forfeitSnlPlayer(next, active.id, config);
  }

  advanceTurn(next, events, config);
  next.revision += 1;
  return { state: next, events };
};

export const forfeitSnlPlayer = (
  state: GameState,
  playerId: string,
  config: SnlConfig = DEFAULT_SNL_CONFIG,
): EngineResult => {
  assertSnlState(state, config);
  if (state.phase === 'finished') {
    throw new GameRuleError('Game is already finished.', 'GAME_FINISHED');
  }

  const next = cloneState(state);
  const targetIndex = next.players.findIndex((p) => p.id === playerId);
  if (targetIndex === -1) {
    throw new GameRuleError('Player not found in game.', 'PLAYER_NOT_FOUND');
  }

  const target = next.players[targetIndex];
  if (target.finishRank !== null) {
    throw new GameRuleError('Player has already finished or forfeited.', 'ALREADY_FINISHED');
  }

  const events: GameEvent[] = [{ type: 'player_forfeited', playerId }];
  target.finishRank = 99;

  const activeRemaining = next.players.filter((p) => p.finishRank === null);
  if (activeRemaining.length <= 1) {
    const winner = activeRemaining[0];
    if (!winner) {
      throw new GameRuleError('No active player remaining to win.', 'INVALID_STATE');
    }
    winner.finishRank = 1;
    next.winnerId = winner.id;
    next.phase = 'finished';
    next.diceValue = null;
    next.consecutiveSixes = 0;
    next.turnExpiresAt = null;
    events.push({ type: 'game_finished', winnerId: winner.id });
  } else if (next.currentPlayerIndex === targetIndex) {
    advanceTurn(next, events, config);
  }

  next.revision += 1;
  return { state: next, events };
};
