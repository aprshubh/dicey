export const PLAYER_COLORS = ['red', 'green', 'yellow', 'blue'] as const;

export type PlayerColor = (typeof PLAYER_COLORS)[number];
export type GameStatus = 'active' | 'completed';

export interface GamePlayer {
    id: string;
    color: PlayerColor;
}

export interface GameToken {
    id: string;
    playerId: string;
    color: PlayerColor;
    /** -1 = yard, 0..51 = shared track, 52..56 = home lane, 57 = finished. */
    progress: number;
}

export interface LudoRules {
    extraTurnOnSix: boolean;
    extraTurnOnCapture: boolean;
    extraTurnOnFinish: boolean;
    threeSixesLoseTurn: boolean;
    captureEnabled: boolean;
    blockadesEnabled: boolean;
    blockadesBlockPath: boolean;
    exactFinishRequired: boolean;
}

export interface LudoGameState {
    id: string;
    status: GameStatus;
    players: GamePlayer[];
    tokens: Record<string, GameToken[]>;
    currentPlayerIndex: number;
    diceValue: number | null;
    consecutiveSixes: number;
    turnNumber: number;
    winnerId: string | null;
    version: number;
    rules: LudoRules;
}

export interface CreateGameInput {
    id: string;
    players: GamePlayer[];
    rules?: Partial<LudoRules>;
}

export type DiceGenerator = () => number;

export type GameEvent =
    | { type: 'DICE_ROLLED'; playerId: string; value: number }
    | { type: 'THREE_SIXES'; playerId: string }
    | { type: 'TOKEN_MOVED'; playerId: string; tokenId: string; from: number; to: number }
    | { type: 'TOKEN_CAPTURED'; playerId: string; tokenId: string; capturedPlayerId: string; capturedTokenId: string }
    | { type: 'TOKEN_FINISHED'; playerId: string; tokenId: string }
    | { type: 'TURN_CHANGED'; playerId: string }
    | { type: 'GAME_WON'; playerId: string };

export interface EngineResult {
    state: LudoGameState;
    events: GameEvent[];
}
