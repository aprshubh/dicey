import { getLegalTokenIdsForGame } from '../../engine/offlineLudo.js';
import type { GameState, PlayerColor } from '../../types.js';
import {
  BASE_SLOTS,
  FINISH_POINTS,
  HOME_PATHS,
  START_OFFSET,
  TRACK_PATH,
} from './board.constants.js';

export const getBoardCoords = (
  color: PlayerColor,
  progress: number,
  tokenIndex: number,
  trackLength: number,
): [number, number] => {
  if (progress < 0) {
    return BASE_SLOTS[color][tokenIndex] ?? [2, 2];
  }
  if (progress < trackLength) {
    return TRACK_PATH[(START_OFFSET[color] + progress) % 52];
  }
  const homeIdx = progress - trackLength;
  if (homeIdx < 5) {
    return HOME_PATHS[color][homeIdx];
  }
  return FINISH_POINTS[color];
};

// Legal moves helper for Online games (matches server/src/game/game.engine.ts and offlineLudo.ts)
export const legalMovesForOnline = (game: GameState | null, userId: string): Set<string> => {
  if (!game || game.phase !== 'awaiting_move' || game.diceValue === null) return new Set();
  return new Set(getLegalTokenIdsForGame(game, userId, game.diceValue));
};
