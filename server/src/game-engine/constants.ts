import type { LudoRules, PlayerColor } from './types.js';

export const TRACK_LENGTH = 52;
export const HOME_LANE_LENGTH = 5;
export const FINISH_PROGRESS = TRACK_LENGTH + HOME_LANE_LENGTH;
export const TOKENS_PER_PLAYER = 4;

export const START_OFFSETS: Record<PlayerColor, number> = {
    red: 0,
    green: 13,
    yellow: 26,
    blue: 39,
};

/** Four start squares plus the four star squares on a classic 52-cell board. */
export const SAFE_TRACK_CELLS = new Set([0, 8, 13, 21, 26, 34, 39, 47]);

export const DEFAULT_LUDO_RULES: LudoRules = {
    extraTurnOnSix: true,
    extraTurnOnCapture: true,
    extraTurnOnFinish: true,
    threeSixesLoseTurn: true,
    captureEnabled: true,
    blockadesEnabled: true,
    blockadesBlockPath: true,
    exactFinishRequired: true,
};
