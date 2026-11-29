export type GameType = 'ludo' | 'snakes_and_ladders';
export type SnlEntryRule = 'classic' | 'open_on_six';
export type PlayerColor = 'red' | 'green' | 'yellow' | 'blue';
export type GamePhase = 'awaiting_roll' | 'awaiting_move' | 'finished';
export type TeamId = 1 | 2;
export type TokensToWin = 1 | 4;

export interface GameToken {
  id: string;
  /**
   * Ludo: -1 = yard, 0..50 = shared circuit, 51..55 = home lane, 56 = finished.
   * Snakes & Ladders: 0 = start dock (off-board), 1..100 = board squares (100 = finished).
   */
  progress: number;
}

export interface GamePlayer {
  id: string;
  name: string;
  color: PlayerColor;
  teamId?: TeamId;
  tokens: GameToken[];
  finishRank: number | null;
  consecutiveTimeouts?: number;
}

export interface LastDiceRoll {
  playerId: string;
  color: PlayerColor;
  value: number;
  rollId: number;
}

export interface SnlMoveTransition {
  playerId: string;
  tokenId: string;
  from: number;
  steppedTo: number;
  finalTo: number;
  trigger: 'none' | 'ladder' | 'snake' | 'overshoot' | 'locked' | 'forfeit';
  rollId: number;
}

export interface GameState {
  id: string;
  gameType?: GameType;
  players: GamePlayer[];
  currentPlayerIndex: number;
  phase: GamePhase;
  diceValue: number | null;
  lastRoll?: LastDiceRoll | null;
  lastSnlMove?: SnlMoveTransition | null;
  consecutiveSixes: number;
  winnerId: string | null;
  winnerTeamId?: TeamId | null;
  teamMode?: boolean;
  tokensToWin?: TokensToWin;
  snlEntryRule?: SnlEntryRule;
  revision: number;
  turnExpiresAt?: string | null;
}

export interface CreateGameOptions {
  teamMode?: boolean;
  tokensToWin?: TokensToWin;
  snlEntryRule?: SnlEntryRule;
}

export interface GameConfig {
  safeCells: readonly number[];
  homeLaneLength: number;
  extraTurnOnSix: boolean;
  extraTurnOnCapture: boolean;
  extraTurnOnFinish: boolean;
  threeSixesForfeit: boolean;
  turnTimeoutSeconds: number;
  maxConsecutiveTimeouts: number;
}

export const DEFAULT_GAME_CONFIG: GameConfig = {
  safeCells: [0, 8, 13, 21, 26, 34, 39, 47],
  homeLaneLength: 5,
  extraTurnOnSix: true,
  extraTurnOnCapture: true,
  extraTurnOnFinish: true,
  threeSixesForfeit: true,
  turnTimeoutSeconds: 30,
  maxConsecutiveTimeouts: 3,
};

export type GameEvent =
  | { type: 'dice_rolled'; playerId: string; value: number }
  | { type: 'turn_changed'; playerId: string }
  | { type: 'token_moved'; playerId: string; tokenId: string; from: number; to: number }
  | { type: 'token_captured'; playerId: string; tokenId: string; byPlayerId: string }
  | { type: 'token_finished'; playerId: string; tokenId: string }
  | { type: 'ladder_climbed'; playerId: string; tokenId: string; from: number; to: number }
  | { type: 'snake_bitten'; playerId: string; tokenId: string; from: number; to: number }
  | { type: 'player_forfeited'; playerId: string }
  | { type: 'game_finished'; winnerId: string; winnerTeamId?: TeamId };

export interface EngineResult {
  state: GameState;
  events: GameEvent[];
}

export interface PlayerInput {
  id: string;
  name: string;
  color: PlayerColor;
}

export class GameRuleError extends Error {
  constructor(message: string, public readonly code: string) {
    super(message);
    this.name = 'GameRuleError';
  }
}
