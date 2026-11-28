export type PlayerColor = "red" | "green" | "yellow" | "blue";
export type GamePhase = "awaiting_roll" | "awaiting_move" | "finished";
export type TeamId = 1 | 2;
export type TokensToWin = 1 | 4;

export interface GamePlayer {
  id: string;
  name: string;
  color: PlayerColor;
  teamId?: TeamId;
  tokens: GameToken[];
  finishRank: number | null;
  consecutiveTimeouts?: number;
}

export interface GameToken {
  id: string;
  /** -1 = yard, 0..50 = shared circuit, 51..55 = home lane, 56 = finished. */
  progress: number;
}

export interface LastDiceRoll {
  playerId: string;
  color: PlayerColor;
  value: number;
  rollId: number;
}

export interface GameState {
  id: string;
  players: GamePlayer[];
  currentPlayerIndex: number;
  phase: GamePhase;
  diceValue: number | null;
  lastRoll?: LastDiceRoll | null;
  consecutiveSixes: number;
  winnerId: string | null;
  winnerTeamId?: TeamId | null;
  teamMode?: boolean;
  tokensToWin?: TokensToWin;
  revision: number;
  turnExpiresAt?: string | null;
}

export interface CreateGameOptions {
  teamMode?: boolean;
  tokensToWin?: TokensToWin;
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
  | { type: "dice_rolled"; playerId: string; value: number }
  | { type: "turn_changed"; playerId: string }
  | { type: "token_moved"; playerId: string; tokenId: string; from: number; to: number }
  | { type: "token_captured"; playerId: string; tokenId: string; byPlayerId: string }
  | { type: "token_finished"; playerId: string; tokenId: string }
  | { type: "player_forfeited"; playerId: string }
  | { type: "game_finished"; winnerId: string; winnerTeamId?: TeamId };

export interface EngineResult {
  state: GameState;
  events: GameEvent[];
}

export interface PlayerInput {
  id: string;
  name: string;
  color: PlayerColor;
}
