import { randomInt } from 'node:crypto';
import { findPlayer, isSafeCell, legalMoves, MAX_CONSECUTIVE_SIXES, TOKENS_PER_PLAYER } from './rules.js';
import type { EngineResult, GameEvent, GameState, PlayerSetup } from './types.js';

export function createGame(gameId: string, setup: PlayerSetup[]): GameState {
  if (!gameId || setup.length < 2 || setup.length > 4) throw new Error('A game requires a unique ID and 2–4 players.');
  if (new Set(setup.map((p) => p.id)).size !== setup.length) throw new Error('Player IDs must be unique.');
  if (new Set(setup.map((p) => p.color)).size !== setup.length) throw new Error('Player colors must be unique.');
  return {
    version: 1, gameId, status: 'active', playerCount: setup.length as 2 | 3 | 4,
    players: setup.map((p) => ({
      id: p.id, displayName: p.displayName.trim().slice(0, 32) || 'Player', color: p.color,
      isBot: Boolean(p.isBot), finished: false, finishRank: null,
      tokens: Array.from({ length: TOKENS_PER_PLAYER }, (_, id) => ({
        id, status: 'base' as const, trackPosition: null, homeStep: 0,
      })),
    })),
    currentPlayerIndex: 0, lastDice: null, consecutiveSixes: 0,
    phase: 'roll', winnerPlayerId: null, turnNumber: 1, revision: 0,
  };
}

const clone = (state: GameState): GameState => structuredClone(state);
const currentPlayer = (state: GameState) => state.players[state.currentPlayerIndex];

function advanceTurn(state: GameState, events: GameEvent[]): void {
  if (state.status === 'finished') return;
  let next = state.currentPlayerIndex;
  for (let i = 0; i < state.players.length; i += 1) {
    next = (next + 1) % state.players.length;
    if (!state.players[next].finished) break;
  }
  state.currentPlayerIndex = next;
  state.consecutiveSixes = 0;
  state.lastDice = null;
  state.phase = 'roll';
  state.turnNumber += 1;
  events.push({ type: 'turn-changed', playerId: currentPlayer(state).id });
}

export function rollDice(state: GameState, playerId: number, value?: number): EngineResult {
  if (state.status !== 'active') return { state, events: [], error: 'GAME_NOT_ACTIVE' };
  if (currentPlayer(state).id !== playerId) return { state, events: [], error: 'NOT_YOUR_TURN' };
  if (state.phase !== 'roll') return { state, events: [], error: 'INVALID_PHASE' };
  const dice = value ?? randomInt(1, 7);
  if (!Number.isInteger(dice) || dice < 1 || dice > 6) return { state, events: [], error: 'INVALID_DICE' };

  const next = clone(state);
  const events: GameEvent[] = [{ type: 'dice-rolled', playerId, value: dice }];
  next.lastDice = dice;
  next.consecutiveSixes = dice === 6 ? next.consecutiveSixes + 1 : 0;

  if (next.consecutiveSixes >= MAX_CONSECUTIVE_SIXES) {
    advanceTurn(next, events);
    next.revision += 1;
    return { state: next, events };
  }

  const legal = legalMoves(next, currentPlayer(next), dice);
  if (legal.length === 0) {
    if (dice === 6) {
      next.phase = 'roll';
      next.lastDice = null;
      next.revision += 1;
      return { state: next, events };
    }
    advanceTurn(next, events);
  } else {
    next.phase = 'move';
  }
  next.revision += 1;
  return { state: next, events, legalTokenIds: legal.map((move) => move.tokenId) };
}

export function moveToken(state: GameState, playerId: number, tokenId: number): EngineResult {
  if (state.status !== 'active') return { state, events: [], error: 'GAME_NOT_ACTIVE' };
  if (currentPlayer(state).id !== playerId) return { state, events: [], error: 'NOT_YOUR_TURN' };
  if (state.phase !== 'move' || state.lastDice === null) return { state, events: [], error: 'INVALID_PHASE' };

  const player = currentPlayer(state);
  const destination = legalMoves(state, player, state.lastDice).find((move) => move.tokenId === tokenId);
  if (!destination) return { state, events: [], error: 'ILLEGAL_MOVE' };

  const next = clone(state);
  const movingPlayer = currentPlayer(next);
  const token = movingPlayer.tokens.find((item) => item.id === tokenId)!;
  const from = token.status === 'base' ? 'base' : token.status === 'track' ? String(token.trackPosition) : token.status === 'home-stretch' ? `home:${token.homeStep}` : 'home';
  token.status = destination.status;
  token.trackPosition = destination.trackPosition;
  token.homeStep = destination.homeStep;

  const events: GameEvent[] = [{
    type: 'token-moved', playerId, tokenId, from,
    to: destination.status === 'track' ? String(destination.trackPosition) : destination.status === 'home-stretch' ? `home:${destination.homeStep}` : destination.status,
  }];

  let captured = false;
  if (destination.status === 'track' && destination.trackPosition !== null && !isSafeCell(destination.trackPosition)) {
    for (const opponent of next.players) {
      if (opponent.id === playerId) continue;
      for (const opponentToken of opponent.tokens) {
        if (opponentToken.status === 'track' && opponentToken.trackPosition === destination.trackPosition) {
          opponentToken.status = 'base';
          opponentToken.trackPosition = null;
          opponentToken.homeStep = 0;
          captured = true;
          events.push({ type: 'token-captured', playerId, tokenId, capturedPlayerId: opponent.id, capturedTokenId: opponentToken.id });
        }
      }
    }
  }

  if (movingPlayer.tokens.every((item) => item.status === 'home')) {
    movingPlayer.finished = true;
    movingPlayer.finishRank = next.players.filter((item) => item.finished).length + 1;
    events.push({ type: 'player-finished', playerId, rank: movingPlayer.finishRank });
  }

  const activePlayers = next.players.filter((item) => !item.finished);
  if (activePlayers.length <= 1) {
    next.status = 'finished';
    next.phase = 'finished';
    next.winnerPlayerId = next.players.find((item) => item.finished)?.id ?? playerId;
    events.push({ type: 'game-finished', winnerPlayerId: next.winnerPlayerId });
  } else if (!movingPlayer.finished && (next.lastDice === 6 || captured)) {
    next.phase = 'roll';
    next.lastDice = null;
  } else {
    advanceTurn(next, events);
  }
  next.revision += 1;
  return { state: next, events };
}

export function snapshotForClient(state: GameState): GameState {
  return clone(state);
}
