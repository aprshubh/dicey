import { randomUUID } from "node:crypto";
import {
  DEFAULT_GAME_CONFIG,
  type EngineResult,
  type GameConfig,
  type GameEvent,
  type GamePlayer,
  type GameState,
  type PlayerInput,
} from "./game.types.js";

const TRACK_LENGTH = 52;
const TOKENS_PER_PLAYER = 4;
const FINISH_PROGRESS = TRACK_LENGTH + DEFAULT_GAME_CONFIG.homeLaneLength;
const START_OFFSETS: Record<GamePlayer["color"], number> = {
  red: 0,
  green: 13,
  yellow: 26,
  blue: 39,
};

export class GameRuleError extends Error {
  constructor(message: string, public readonly code: string) {
    super(message);
    this.name = "GameRuleError";
  }
}

const cloneState = (state: GameState): GameState => ({
  ...state,
  players: state.players.map((player) => ({
    ...player,
    tokens: player.tokens.map((token) => ({ ...token })),
  })),
});

const currentPlayer = (state: GameState): GamePlayer => state.players[state.currentPlayerIndex];

const nextActivePlayerIndex = (state: GameState): number => {
  for (let offset = 1; offset <= state.players.length; offset += 1) {
    const index = (state.currentPlayerIndex + offset) % state.players.length;
    if (state.players[index].finishRank === null) return index;
  }
  return state.currentPlayerIndex;
};

const advanceTurn = (state: GameState, events: GameEvent[]): void => {
  state.currentPlayerIndex = nextActivePlayerIndex(state);
  state.phase = "awaiting_roll";
  state.diceValue = null;
  state.consecutiveSixes = 0;
  events.push({ type: "turn_changed", playerId: currentPlayer(state).id });
};

const globalCell = (player: GamePlayer, progress: number): number =>
  (START_OFFSETS[player.color] + progress) % TRACK_LENGTH;

export const createGame = (
  players: PlayerInput[],
  id = randomUUID(),
): GameState => {
  if (players.length < 2 || players.length > 4) {
    throw new GameRuleError("A Ludo game requires 2 to 4 players.", "INVALID_PLAYER_COUNT");
  }
  if (new Set(players.map((player) => player.id)).size !== players.length) {
    throw new GameRuleError("Player IDs must be unique.", "DUPLICATE_PLAYER");
  }
  if (new Set(players.map((player) => player.color)).size !== players.length) {
    throw new GameRuleError("Player colors must be unique.", "DUPLICATE_COLOR");
  }
  const state: GameState = {
    id,
    players: players.map((player) => ({
      ...player,
      tokens: Array.from({ length: TOKENS_PER_PLAYER }, (_, index) => ({
        id: `${player.id}:token:${index + 1}`,
        progress: -1,
      })),
      finishRank: null,
    })),
    currentPlayerIndex: 0,
    phase: "awaiting_roll",
    diceValue: null,
    consecutiveSixes: 0,
    winnerId: null,
    revision: 0,
  };
  return state;
};

export const getLegalTokenIds = (
  state: GameState,
  playerId: string,
  diceValue: number,
  config: GameConfig = DEFAULT_GAME_CONFIG,
): string[] => {
  if (state.phase !== "awaiting_move" || state.diceValue !== diceValue) return [];
  const player = state.players.find((item) => item.id === playerId);
  if (!player || player.id !== currentPlayer(state).id || player.finishRank !== null) return [];
  const finish = TRACK_LENGTH + config.homeLaneLength;
  return player.tokens
    .filter((token) => {
      if (token.progress === -1) return diceValue === 6;
      if (token.progress >= finish) return false;
      return token.progress + diceValue <= finish;
    })
    .map((token) => token.id);
};

export const rollDice = (
  state: GameState,
  playerId: string,
  value: number,
  config: GameConfig = DEFAULT_GAME_CONFIG,
): EngineResult => {
  if (state.phase !== "awaiting_roll" || state.winnerId !== null) {
    throw new GameRuleError("The game is not waiting for a dice roll.", "INVALID_PHASE");
  }
  if (currentPlayer(state).id !== playerId) {
    throw new GameRuleError("It is not this player's turn.", "NOT_YOUR_TURN");
  }
  if (!Number.isInteger(value) || value < 1 || value > 6) {
    throw new GameRuleError("Dice value must be an integer from 1 to 6.", "INVALID_DICE");
  }

  const next = cloneState(state);
  const events: GameEvent[] = [{ type: "dice_rolled", playerId, value }];
  next.diceValue = value;
  next.consecutiveSixes = value === 6 ? next.consecutiveSixes + 1 : 0;
  next.revision += 1;

  if (config.threeSixesForfeit && next.consecutiveSixes >= 3) {
    advanceTurn(next, events);
    return { state: next, events };
  }

  next.phase = "awaiting_move";
  const legal = getLegalTokenIds(next, playerId, value, config);
  if (legal.length === 0 && !(value === 6 && config.extraTurnOnSix)) {
    advanceTurn(next, events);
  } else if (legal.length === 0) {
    // A six still grants another roll even when no token can move.
    // Keep the consecutive-six counter so the configured penalty remains enforceable.
    next.phase = "awaiting_roll";
    next.diceValue = null;
  }
  return { state: next, events };
};

export const moveToken = (
  state: GameState,
  playerId: string,
  tokenId: string,
  config: GameConfig = DEFAULT_GAME_CONFIG,
): EngineResult => {
  if (state.phase !== "awaiting_move" || state.diceValue === null || state.winnerId !== null) {
    throw new GameRuleError("The game is not waiting for a token move.", "INVALID_PHASE");
  }
  if (currentPlayer(state).id !== playerId) {
    throw new GameRuleError("It is not this player's turn.", "NOT_YOUR_TURN");
  }
  const diceValue = state.diceValue;
  const legal = getLegalTokenIds(state, playerId, diceValue, config);
  if (!legal.includes(tokenId)) {
    throw new GameRuleError("This token cannot make the rolled move.", "ILLEGAL_MOVE");
  }

  const next = cloneState(state);
  const events: GameEvent[] = [];
  const player = currentPlayer(next);
  const token = player.tokens.find((item) => item.id === tokenId)!;
  const from = token.progress;
  const to = from === -1 ? 0 : from + diceValue;
  token.progress = to;
  events.push({ type: "token_moved", playerId, tokenId, from, to });

  let captured = false;
  if (to < TRACK_LENGTH) {
    const cell = globalCell(player, to);
    if (!config.safeCells.includes(cell)) {
      for (const opponent of next.players) {
        if (opponent.id === playerId) continue;
        for (const opponentToken of opponent.tokens) {
          if (opponentToken.progress >= 0 && opponentToken.progress < TRACK_LENGTH &&
              globalCell(opponent, opponentToken.progress) === cell) {
            opponentToken.progress = -1;
            captured = true;
            events.push({
              type: "token_captured",
              playerId: opponent.id,
              tokenId: opponentToken.id,
              byPlayerId: playerId,
            });
          }
        }
      }
    }
  }

  if (to === TRACK_LENGTH + config.homeLaneLength) {
    events.push({ type: "token_finished", playerId, tokenId });
  }

  const finish = TRACK_LENGTH + config.homeLaneLength;
  if (player.tokens.every((item) => item.progress === finish)) {
    player.finishRank = 1;
    next.winnerId = player.id;
    next.phase = "finished";
    next.diceValue = null;
    events.push({ type: "game_finished", winnerId: player.id });
    next.revision += 1;
    return { state: next, events };
  }

  const extraTurn = (config.extraTurnOnSix && diceValue === 6) ||
    (config.extraTurnOnCapture && captured);
  next.revision += 1;
  if (extraTurn) {
    next.phase = "awaiting_roll";
    next.diceValue = null;
    // Consecutive six count persists until a non-six roll or turn change.
  } else {
    advanceTurn(next, events);
  }
  return { state: next, events };
};
