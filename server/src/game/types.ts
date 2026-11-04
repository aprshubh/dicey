export type TokenStatus = 'base' | 'track' | 'home-stretch' | 'home';
export type PlayerColor = 'red' | 'green' | 'blue' | 'yellow';

export interface TokenState {
  id: number;
  status: TokenStatus;
  trackPosition: number | null;
  homeStep: number;
}

export interface PlayerState {
  id: number;
  displayName: string;
  color: PlayerColor;
  isBot: boolean;
  tokens: TokenState[];
  finished: boolean;
  finishRank: number | null;
}

export interface GameState {
  version: 1;
  gameId: string;
  status: 'waiting' | 'active' | 'finished';
  playerCount: 2 | 3 | 4;
  players: PlayerState[];
  currentPlayerIndex: number;
  lastDice: number | null;
  consecutiveSixes: number;
  phase: 'roll' | 'move' | 'finished';
  winnerPlayerId: number | null;
  turnNumber: number;
  revision: number;
}

export type GameEvent =
  | { type: 'dice-rolled'; playerId: number; value: number }
  | { type: 'token-moved'; playerId: number; tokenId: number; from: string; to: string }
  | { type: 'token-captured'; playerId: number; tokenId: number; capturedPlayerId: number; capturedTokenId: number }
  | { type: 'turn-changed'; playerId: number }
  | { type: 'player-finished'; playerId: number; rank: number }
  | { type: 'game-finished'; winnerPlayerId: number };

export interface EngineResult {
  state: GameState;
  events: GameEvent[];
  legalTokenIds?: number[];
  error?: 'GAME_NOT_ACTIVE' | 'NOT_YOUR_TURN' | 'INVALID_PHASE' | 'INVALID_DICE' | 'NO_LEGAL_MOVE' | 'ILLEGAL_MOVE';
}

export interface PlayerSetup {
  id: number;
  displayName: string;
  color: PlayerColor;
  isBot?: boolean;
}
