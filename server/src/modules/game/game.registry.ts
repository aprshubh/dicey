import {
  GameRuleError,
  type CreateGameOptions,
  type EngineResult,
  type GameState,
  type GameType,
  type PlayerInput,
} from './shared/index.js';
import {
  createGame as createLudoGame,
  forfeitPlayer as forfeitLudoPlayer,
  handleTurnTimeout as handleLudoTurnTimeout,
  moveToken as moveLudoToken,
  rollDice as rollLudoDice,
} from './ludo/index.js';
import {
  createSnlGame,
  forfeitSnlPlayer,
  handleSnlTurnTimeout,
  rollSnlDice,
} from './snakes-and-ladders/index.js';

export const resolveGameType = (gameType?: GameType): GameType =>
  gameType === 'snakes_and_ladders' ? 'snakes_and_ladders' : 'ludo';

export const createGameByType = (
  gameType: GameType | undefined,
  players: PlayerInput[],
  options: CreateGameOptions = {},
): GameState => {
  if (resolveGameType(gameType) === 'snakes_and_ladders') {
    return createSnlGame(players, undefined, undefined, options);
  }
  return createLudoGame(players, undefined, undefined, options);
};

export const rollDiceByType = (
  state: GameState,
  playerId: string,
  diceValue: number,
): EngineResult => {
  if (resolveGameType(state.gameType) === 'snakes_and_ladders') {
    return rollSnlDice(state, playerId, diceValue);
  }
  return rollLudoDice(state, playerId, diceValue);
};

export const moveTokenByType = (
  state: GameState,
  playerId: string,
  tokenId: string,
): EngineResult => {
  if (resolveGameType(state.gameType) === 'snakes_and_ladders') {
    throw new GameRuleError(
      'Snakes & Ladders moves automatically when rolling the dice.',
      'INVALID_ACTION',
    );
  }
  return moveLudoToken(state, playerId, tokenId);
};

export const handleTurnTimeoutByType = (state: GameState): EngineResult => {
  if (resolveGameType(state.gameType) === 'snakes_and_ladders') {
    return handleSnlTurnTimeout(state);
  }
  return handleLudoTurnTimeout(state);
};

export const forfeitPlayerByType = (state: GameState, playerId: string): EngineResult => {
  if (resolveGameType(state.gameType) === 'snakes_and_ladders') {
    return forfeitSnlPlayer(state, playerId);
  }
  return forfeitLudoPlayer(state, playerId);
};
