import { randomUUID } from 'node:crypto';
import {
  DEFAULT_GAME_CONFIG,
  GameRuleError,
  rollSecureDice,
  type CreateGameOptions,
  type EngineResult,
  type GameConfig,
  type GameEvent,
  type GamePlayer,
  type GameState,
  type PlayerColor,
  type PlayerInput,
  type TeamId,
  type TokensToWin,
} from '../shared/index.js';

export { GameRuleError, rollSecureDice };

const BOARD_TRACK_CELLS = 52;
const OUTER_TRACK_STEPS = 51; // 0..50 = 51 outer steps before turning into colored home lane
const TOKENS_PER_PLAYER = 4;
const CLOCKWISE_COLORS: readonly PlayerColor[] = ['red', 'green', 'yellow', 'blue'];
const START_OFFSETS: Record<PlayerColor, number> = {
  red: 0,
  green: 13,
  yellow: 26,
  blue: 39,
};

export const teamForColor = (color: PlayerColor): TeamId =>
  color === 'red' || color === 'yellow' ? 1 : 2;

const isTeamMode = (state: GameState): boolean => Boolean(state.teamMode);

const getTokensToWin = (state: GameState): TokensToWin =>
  state.tokensToWin === 1 ? 1 : 4;

const areTeammates = (a: GamePlayer, b: GamePlayer, teamMode: boolean): boolean => {
  if (a.id === b.id) return true;
  if (!teamMode) return false;
  return a.teamId !== undefined && a.teamId === b.teamId;
};

const findTeammate = (state: GameState, player: GamePlayer): GamePlayer | undefined => {
  if (!isTeamMode(state) || player.teamId === undefined) return undefined;
  return state.players.find((p) => p.id !== player.id && p.teamId === player.teamId);
};

export const getControllablePlayer = (state: GameState, player: GamePlayer): GamePlayer | null => {
  if (player.finishRank === 99) return null;
  if (player.finishRank === null) return player;
  if (isTeamMode(state) && player.finishRank === 1) {
    const teammate = findTeammate(state, player);
    if (teammate && teammate.finishRank === null) {
      return teammate;
    }
  }
  return null;
};

const finishProgress = (config: GameConfig): number =>
  OUTER_TRACK_STEPS + config.homeLaneLength;

const cloneState = (state: GameState): GameState => ({
  ...state,
  players: state.players.map((player) => ({
    ...player,
    tokens: player.tokens.map((token) => ({ ...token })),
  })),
});

const currentPlayer = (state: GameState): GamePlayer => {
  const player = state.players[state.currentPlayerIndex];
  if (!player) {
    throw new GameRuleError('Game state has an invalid current player index.', 'INVALID_STATE');
  }
  return player;
};

const assertConfig = (config: GameConfig): void => {
  if (!Number.isInteger(config.homeLaneLength) ||
      config.homeLaneLength < 1 || config.homeLaneLength > 6) {
    throw new GameRuleError('Home lane length must be between 1 and 6.', 'INVALID_CONFIG');
  }
  if (!Number.isInteger(config.turnTimeoutSeconds) ||
      config.turnTimeoutSeconds < 5 || config.turnTimeoutSeconds > 300) {
    throw new GameRuleError('Turn timeout must be an integer between 5 and 300 seconds.', 'INVALID_CONFIG');
  }
  if (!Number.isInteger(config.maxConsecutiveTimeouts) || config.maxConsecutiveTimeouts < 1) {
    throw new GameRuleError('Max consecutive timeouts must be a positive integer.', 'INVALID_CONFIG');
  }
  if (new Set(config.safeCells).size !== config.safeCells.length ||
      config.safeCells.some((cell) => !Number.isInteger(cell) || cell < 0 || cell >= BOARD_TRACK_CELLS)) {
    throw new GameRuleError('Safe cells must be unique track positions from 0 to 51.', 'INVALID_CONFIG');
  }
};

const assertState = (state: GameState, config: GameConfig): void => {
  assertConfig(config);
  if (!state || typeof state.id !== 'string' || !state.id ||
      !['awaiting_roll', 'awaiting_move', 'finished'].includes(state.phase) ||
      !Array.isArray(state.players) ||
      state.players.length < 2 || state.players.length > 4 ||
      !Number.isInteger(state.currentPlayerIndex) ||
      state.currentPlayerIndex < 0 || state.currentPlayerIndex >= state.players.length ||
      !Number.isInteger(state.revision) || state.revision < 0 ||
      !Number.isInteger(state.consecutiveSixes) || state.consecutiveSixes < 0) {
    throw new GameRuleError('Game state is malformed.', 'INVALID_STATE');
  }

  if (state.tokensToWin !== undefined && state.tokensToWin !== 1 && state.tokensToWin !== 4) {
    throw new GameRuleError('tokensToWin must be 1 or 4.', 'INVALID_STATE');
  }
  if (state.teamMode && state.players.length !== 4) {
    throw new GameRuleError('Team mode requires exactly 4 players.', 'INVALID_STATE');
  }

  const ids = new Set<string>();
  const colors = new Set<string>();
  const tokenIds = new Set<string>();
  for (const player of state.players) {
    if (!player.id || !player.name || ids.has(player.id) || colors.has(player.color) ||
        !Array.isArray(player.tokens) || player.tokens.length !== TOKENS_PER_PLAYER ||
        (player.finishRank !== null && (!Number.isInteger(player.finishRank) || player.finishRank < 1)) ||
        (state.teamMode && player.teamId !== 1 && player.teamId !== 2) ||
        !['red', 'green', 'yellow', 'blue'].includes(player.color)) {
      throw new GameRuleError('Game player data is malformed.', 'INVALID_STATE');
    }
    ids.add(player.id);
    colors.add(player.color);
    for (const token of player.tokens) {
      if (!token.id || tokenIds.has(token.id) || !Number.isInteger(token.progress) ||
          token.progress < -1 || token.progress > finishProgress(config)) {
        throw new GameRuleError('Game token data is malformed.', 'INVALID_STATE');
      }
      tokenIds.add(token.id);
    }
  }

  if (state.phase === 'awaiting_move' &&
      (!Number.isInteger(state.diceValue) || state.diceValue! < 1 || state.diceValue! > 6)) {
    throw new GameRuleError('Awaiting-move state must contain a valid dice value.', 'INVALID_STATE');
  }
  if (state.phase !== 'awaiting_move' && state.diceValue !== null) {
    throw new GameRuleError('Dice value must be empty outside the move phase.', 'INVALID_STATE');
  }
  const winnerExists = state.winnerId !== null &&
    state.players.some((player) => player.id === state.winnerId);
  if (state.phase === 'finished' && (!state.winnerId || !winnerExists)) {
    throw new GameRuleError('Finished game must contain a valid winner.', 'INVALID_STATE');
  }
  if (state.phase !== 'finished' && state.winnerId !== null) {
    throw new GameRuleError('Only a finished game can contain a winner.', 'INVALID_STATE');
  }
};

const nextActivePlayerIndex = (state: GameState): number => {
  for (let offset = 1; offset <= state.players.length; offset += 1) {
    const index = (state.currentPlayerIndex + offset) % state.players.length;
    if (getControllablePlayer(state, state.players[index]) !== null) return index;
  }
  return state.currentPlayerIndex;
};

const calculateTurnExpiry = (config: GameConfig): string =>
  new Date(Date.now() + config.turnTimeoutSeconds * 1000).toISOString();

const advanceTurn = (state: GameState, events: GameEvent[], config: GameConfig = DEFAULT_GAME_CONFIG): void => {
  state.currentPlayerIndex = nextActivePlayerIndex(state);
  state.phase = 'awaiting_roll';
  state.diceValue = null;
  state.consecutiveSixes = 0;
  state.turnExpiresAt = calculateTurnExpiry(config);
  events.push({ type: 'turn_changed', playerId: currentPlayer(state).id });
};

const globalCell = (player: GamePlayer, progress: number): number =>
  (START_OFFSETS[player.color] + progress) % BOARD_TRACK_CELLS;

const isBlockedByBlockade = (
  player: GamePlayer,
  from: number,
  to: number,
  players: GamePlayer[],
  safeCells: readonly number[],
  teamMode: boolean,
): boolean => {
  const pathStart = from < 0 ? 0 : from + 1;
  for (let progress = pathStart; progress <= to && progress < OUTER_TRACK_STEPS; progress += 1) {
    const cell = globalCell(player, progress);
    // Safe cells (start squares & star cells) are shared safe zones and never form blockades
    if (safeCells.includes(cell)) continue;
    if (teamMode) {
      const teamCounts = new Map<TeamId, number>();
      for (const participant of players) {
        if (participant.id === player.id || areTeammates(player, participant, true)) {
          continue;
        }
        const occupying = participant.tokens.filter(
          (token) => token.progress >= 0 &&
            token.progress < OUTER_TRACK_STEPS &&
            globalCell(participant, token.progress) === cell,
        ).length;
        if (occupying > 0 && participant.teamId !== undefined) {
          const total = (teamCounts.get(participant.teamId) ?? 0) + occupying;
          if (total >= 2) return true;
          teamCounts.set(participant.teamId, total);
        }
      }
    } else {
      for (const participant of players) {
        if (participant.id === player.id || areTeammates(player, participant, false)) {
          continue;
        }
        const occupying = participant.tokens.filter(
          (token) => token.progress >= 0 &&
            token.progress < OUTER_TRACK_STEPS &&
            globalCell(participant, token.progress) === cell,
        ).length;
        if (occupying >= 2) return true;
      }
    }
  }
  return false;
};

export const createGame = (
  players: PlayerInput[],
  id = randomUUID(),
  config: GameConfig = DEFAULT_GAME_CONFIG,
  options: CreateGameOptions = {},
): GameState => {
  assertConfig(config);
  const teamMode = Boolean(options.teamMode);
  const tokensToWin: TokensToWin = options.tokensToWin ?? 4;
  if (tokensToWin !== 1 && tokensToWin !== 4) {
    throw new GameRuleError('tokensToWin must be 1 or 4.', 'INVALID_CONFIG');
  }
  if (!Array.isArray(players) || players.length < 2 || players.length > 4) {
    throw new GameRuleError('A Ludo game requires 2 to 4 players.', 'INVALID_PLAYER_COUNT');
  }
  if (teamMode && players.length !== 4) {
    throw new GameRuleError('Team mode requires exactly 4 players.', 'INVALID_TEAM_MODE');
  }
  if (players.some((player) =>
    !player || typeof player.id !== 'string' || !player.id.trim() ||
    typeof player.name !== 'string' || !player.name.trim() ||
    !['red', 'green', 'yellow', 'blue'].includes(player.color))) {
    throw new GameRuleError('Every player must have a valid ID, name and color.', 'INVALID_PLAYER');
  }
  if (new Set(players.map((player) => player.id)).size !== players.length) {
    throw new GameRuleError('Player IDs must be unique.', 'DUPLICATE_PLAYER');
  }
  if (new Set(players.map((player) => player.color)).size !== players.length) {
    throw new GameRuleError('Player colors must be unique.', 'DUPLICATE_COLOR');
  }

  const sortedPlayers = [...players].sort(
    (a, b) => CLOCKWISE_COLORS.indexOf(a.color) - CLOCKWISE_COLORS.indexOf(b.color),
  );

  return {
    id,
    gameType: 'ludo',
    players: sortedPlayers.map((player) => ({
      ...player,
      name: player.name.trim(),
      ...(teamMode ? { teamId: teamForColor(player.color) } : {}),
      tokens: Array.from({ length: TOKENS_PER_PLAYER }, (_, index) => ({
        id: `${player.id}:token:${index + 1}`,
        progress: -1,
      })),
      finishRank: null,
    })),
    currentPlayerIndex: 0,
    phase: 'awaiting_roll',
    diceValue: null,
    consecutiveSixes: 0,
    winnerId: null,
    winnerTeamId: null,
    teamMode,
    tokensToWin,
    revision: 0,
    turnExpiresAt: calculateTurnExpiry(config),
  };
};

export const getLegalTokenIds = (
  state: GameState,
  playerId: string,
  diceValue: number,
  config: GameConfig = DEFAULT_GAME_CONFIG,
): string[] => {
  assertState(state, config);
  if (state.phase !== 'awaiting_move' || state.diceValue !== diceValue) return [];
  const player = state.players.find((item) => item.id === playerId);
  if (!player || player.id !== currentPlayer(state).id) return [];
  const controllable = getControllablePlayer(state, player);
  if (!controllable) return [];

  const finish = finishProgress(config);
  const teamMode = isTeamMode(state);
  return controllable.tokens
    .filter((token) => {
      if (token.progress === -1) {
        if (diceValue !== 6) return false;
        return !isBlockedByBlockade(controllable, -1, 0, state.players, config.safeCells, teamMode);
      }
      if (token.progress >= finish) return false;
      const target = token.progress + diceValue;
      if (target > finish) return false;
      if (isBlockedByBlockade(controllable, token.progress, target, state.players, config.safeCells, teamMode)) {
        return false;
      }
      return true;
    })
    .map((token) => token.id);
};

export const rollDice = (
  state: GameState,
  playerId: string,
  value: number,
  config: GameConfig = DEFAULT_GAME_CONFIG,
): EngineResult => {
  assertState(state, config);
  if (state.phase !== 'awaiting_roll' || state.winnerId !== null) {
    throw new GameRuleError('The game is not waiting for a dice roll.', 'INVALID_PHASE');
  }
  if (currentPlayer(state).id !== playerId) {
    throw new GameRuleError('It is not this player\'s turn.', 'NOT_YOUR_TURN');
  }
  if (!Number.isInteger(value) || value < 1 || value > 6) {
    throw new GameRuleError('Dice value must be an integer from 1 to 6.', 'INVALID_DICE');
  }

  const next = cloneState(state);
  const roller = currentPlayer(next);
  roller.consecutiveTimeouts = 0;
  const events: GameEvent[] = [{ type: 'dice_rolled', playerId, value }];
  next.diceValue = value;
  next.consecutiveSixes = value === 6 ? next.consecutiveSixes + 1 : 0;
  next.revision += 1;
  next.lastRoll = {
    playerId,
    color: roller.color,
    value,
    rollId: next.revision,
  };

  if (config.threeSixesForfeit && next.consecutiveSixes >= 3) {
    advanceTurn(next, events, config);
    return { state: next, events };
  }

  next.phase = 'awaiting_move';
  next.turnExpiresAt = calculateTurnExpiry(config);
  const legal = getLegalTokenIds(next, playerId, value, config);
  if (legal.length === 0 && !(value === 6 && config.extraTurnOnSix)) {
    advanceTurn(next, events, config);
  } else if (legal.length === 0) {
    next.phase = 'awaiting_roll';
    next.diceValue = null;
    next.turnExpiresAt = calculateTurnExpiry(config);
  }
  return { state: next, events };
};

export const moveToken = (
  state: GameState,
  playerId: string,
  tokenId: string,
  config: GameConfig = DEFAULT_GAME_CONFIG,
): EngineResult => {
  assertState(state, config);
  if (state.phase !== 'awaiting_move' || state.diceValue === null || state.winnerId !== null) {
    throw new GameRuleError('The game is not waiting for a token move.', 'INVALID_PHASE');
  }
  if (currentPlayer(state).id !== playerId) {
    throw new GameRuleError('It is not this player\'s turn.', 'NOT_YOUR_TURN');
  }

  const diceValue = state.diceValue;
  const legal = getLegalTokenIds(state, playerId, diceValue, config);
  if (!legal.includes(tokenId)) {
    throw new GameRuleError('This token cannot make the rolled move.', 'ILLEGAL_MOVE');
  }

  const next = cloneState(state);
  const events: GameEvent[] = [];
  const mover = currentPlayer(next);
  mover.consecutiveTimeouts = 0;
  const owner = getControllablePlayer(next, mover);
  if (!owner) throw new GameRuleError('Player has no controllable tokens.', 'ILLEGAL_MOVE');
  const token = owner.tokens.find((item) => item.id === tokenId);
  if (!token) throw new GameRuleError('Token does not exist.', 'TOKEN_NOT_FOUND');

  const from = token.progress;
  const to = from === -1 ? 0 : from + diceValue;
  token.progress = to;
  events.push({ type: 'token_moved', playerId: owner.id, tokenId, from, to });

  const teamMode = isTeamMode(next);
  let captured = false;
  if (to < OUTER_TRACK_STEPS) {
    const cell = globalCell(owner, to);
    if (!config.safeCells.includes(cell)) {
      if (teamMode) {
        const oppByTeam = new Map<TeamId, Array<{ opponent: GamePlayer; token: GamePlayer['tokens'][number] }>>();
        for (const opponent of next.players) {
          if (areTeammates(owner, opponent, true) || opponent.teamId === undefined) continue;
          const occupants = opponent.tokens.filter(
            (item) => item.progress >= 0 &&
              item.progress < OUTER_TRACK_STEPS &&
              globalCell(opponent, item.progress) === cell,
          );
          if (occupants.length > 0) {
            const list = oppByTeam.get(opponent.teamId) ?? [];
            for (const item of occupants) list.push({ opponent, token: item });
            oppByTeam.set(opponent.teamId, list);
          }
        }
        for (const list of oppByTeam.values()) {
          if (list.length === 1) {
            list[0].token.progress = -1;
            captured = true;
            events.push({
              type: 'token_captured',
              playerId: list[0].opponent.id,
              tokenId: list[0].token.id,
              byPlayerId: mover.id,
            });
          }
        }
      } else {
        for (const opponent of next.players) {
          if (areTeammates(owner, opponent, false)) continue;
          const occupants = opponent.tokens.filter(
            (item) => item.progress >= 0 &&
              item.progress < OUTER_TRACK_STEPS &&
              globalCell(opponent, item.progress) === cell,
          );
          if (occupants.length === 1) {
            occupants[0].progress = -1;
            captured = true;
            events.push({
              type: 'token_captured',
              playerId: opponent.id,
              tokenId: occupants[0].id,
              byPlayerId: mover.id,
            });
          }
        }
      }
    }
  }

  const finish = finishProgress(config);
  const finishedToken = to === finish;
  if (finishedToken) {
    events.push({ type: 'token_finished', playerId: owner.id, tokenId });
  }

  const finishedCount = owner.tokens.filter((item) => item.progress === finish).length;
  if (finishedCount >= getTokensToWin(next)) {
    owner.finishRank = 1;
    if (!teamMode) {
      next.winnerId = owner.id;
      next.phase = 'finished';
      next.diceValue = null;
      next.turnExpiresAt = null;
      events.push({ type: 'game_finished', winnerId: owner.id });
      next.revision += 1;
      return { state: next, events };
    }

    const teamMembers = next.players.filter(
      (p) => p.teamId === owner.teamId,
    );
    if (teamMembers.length > 0 && teamMembers.every((p) => p.finishRank === 1)) {
      next.winnerId = mover.id;
      next.winnerTeamId = owner.teamId ?? null;
      next.phase = 'finished';
      next.diceValue = null;
      next.turnExpiresAt = null;
      events.push({
        type: 'game_finished',
        winnerId: mover.id,
        winnerTeamId: owner.teamId,
      });
      next.revision += 1;
      return { state: next, events };
    }
  }

  const extraTurn = (config.extraTurnOnSix && diceValue === 6) ||
    (config.extraTurnOnCapture && captured) ||
    (config.extraTurnOnFinish && finishedToken);
  next.revision += 1;
  if (extraTurn) {
    next.phase = 'awaiting_roll';
    next.diceValue = null;
    next.turnExpiresAt = calculateTurnExpiry(config);
  } else {
    advanceTurn(next, events, config);
  }
  return { state: next, events };
};

export const handleTurnTimeout = (
  state: GameState,
  config: GameConfig = DEFAULT_GAME_CONFIG,
  now = new Date(),
): EngineResult => {
  assertState(state, config);
  if (state.phase === 'finished' || state.winnerId !== null) {
    throw new GameRuleError('Game has already finished.', 'INVALID_PHASE');
  }

  const expiresMs = state.turnExpiresAt ? Date.parse(state.turnExpiresAt) : NaN;
  if (!Number.isFinite(expiresMs) || expiresMs > now.getTime()) {
    throw new GameRuleError('The current turn has not expired yet.', 'TURN_NOT_EXPIRED');
  }

  const next = cloneState(state);
  const player = currentPlayer(next);
  const missedCount = (player.consecutiveTimeouts ?? 0) + 1;
  player.consecutiveTimeouts = missedCount;

  // Auto-forfeit after maxConsecutiveTimeouts missed turns to prevent abandoned zombie games (H4)
  if (missedCount >= config.maxConsecutiveTimeouts) {
    return forfeitPlayer(next, player.id, config);
  }

  // If active player was supposed to move a token, auto-play the first legal move
  if (next.phase === 'awaiting_move' && next.diceValue !== null) {
    const legalTokenIds = getLegalTokenIds(next, player.id, next.diceValue, config);
    if (legalTokenIds.length > 0) {
      const moved = moveToken(next, player.id, legalTokenIds[0], config);
      // Preserve missed-turn counter since this move was auto-played by timeout, not the user
      const movedPlayer = moved.state.players.find((p) => p.id === player.id);
      if (movedPlayer) movedPlayer.consecutiveTimeouts = missedCount;
      return moved;
    }
  }

  // Advance turn if awaiting roll or no moves were possible
  const events: GameEvent[] = [];
  advanceTurn(next, events, config);
  next.revision += 1;
  return { state: next, events };
};

export const forfeitPlayer = (
  state: GameState,
  playerId: string,
  config: GameConfig = DEFAULT_GAME_CONFIG,
): EngineResult => {
  assertState(state, config);
  if (state.phase === 'finished' || state.winnerId !== null) {
    throw new GameRuleError('Game has already finished.', 'INVALID_PHASE');
  }

  const next = cloneState(state);
  const events: GameEvent[] = [];
  const player = next.players.find((p) => p.id === playerId);
  if (!player) {
    throw new GameRuleError('Player is not in this game.', 'PLAYER_NOT_FOUND');
  }
  const teamMode = isTeamMode(next);
  if (player.finishRank === 99 || (!teamMode && player.finishRank !== null)) {
    throw new GameRuleError('Player has already finished or forfeited.', 'ALREADY_FINISHED');
  }

  const wasUnfinished = player.finishRank === null;
  // Mark player as forfeited; only clear tokens if they had not already finished
  player.finishRank = 99;
  if (wasUnfinished) {
    for (const token of player.tokens) {
      token.progress = -1;
    }
  }
  events.push({ type: 'player_forfeited', playerId });

  if (teamMode) {
    // In 2v2 team mode, a teammate forfeit forfeits the team immediately and awards victory to the opposing team.
    const opposingTeamMember = next.players.find(
      (p) => p.teamId !== player.teamId && p.finishRank !== 99,
    );
    if (!opposingTeamMember) {
      throw new GameRuleError('No active opposing team remaining to win.', 'INVALID_STATE');
    }
    for (const member of next.players) {
      if (member.teamId === opposingTeamMember.teamId) {
        member.finishRank = 1;
      }
    }
    next.winnerId = opposingTeamMember.id;
    next.winnerTeamId = opposingTeamMember.teamId ?? null;
    next.phase = 'finished';
    next.diceValue = null;
    next.turnExpiresAt = null;
    events.push({
      type: 'game_finished',
      winnerId: opposingTeamMember.id,
      winnerTeamId: opposingTeamMember.teamId,
    });
  } else {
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
      next.turnExpiresAt = null;
      events.push({ type: 'game_finished', winnerId: winner.id });
    } else if (next.players[next.currentPlayerIndex].id === playerId) {
      advanceTurn(next, events, config);
    }
  }

  next.revision += 1;
  return { state: next, events };
};
