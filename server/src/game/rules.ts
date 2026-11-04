import type { GameState, PlayerState, TokenState } from './types.js';

export const TRACK_LENGTH = 52;
export const HOME_STRETCH_LENGTH = 5;
export const TOKENS_PER_PLAYER = 4;
export const START_CELLS = [0, 13, 39, 26] as const;
export const SAFE_CELLS = new Set([0, 8, 13, 21, 26, 34, 39, 47]);
export const MAX_CONSECUTIVE_SIXES = 3;

export const homeEntryCell = (playerIndex: number): number =>
  (START_CELLS[playerIndex] + TRACK_LENGTH - 1) % TRACK_LENGTH;

export const isSafeCell = (cell: number): boolean => SAFE_CELLS.has(cell);

export interface LegalDestination {
  tokenId: number;
  status: TokenState['status'];
  trackPosition: number | null;
  homeStep: number;
}

export function legalMoves(state: GameState, player: PlayerState, dice: number): LegalDestination[] {
  if (!Number.isInteger(dice) || dice < 1 || dice > 6) return [];
  const playerIndex = state.players.findIndex((p) => p.id === player.id);
  if (playerIndex < 0) return [];
  const entry = homeEntryCell(playerIndex);
  const moves: LegalDestination[] = [];

  for (const token of player.tokens) {
    if (token.status === 'home') continue;
    if (token.status === 'base') {
      if (dice === 6) moves.push({ tokenId: token.id, status: 'track', trackPosition: START_CELLS[playerIndex], homeStep: 0 });
      continue;
    }
    if (token.status === 'home-stretch') {
      const step = token.homeStep + dice;
      if (step <= HOME_STRETCH_LENGTH) moves.push({ tokenId: token.id, status: step === HOME_STRETCH_LENGTH ? 'home' : 'home-stretch', trackPosition: null, homeStep: step });
      continue;
    }

    if (token.trackPosition === null || token.trackPosition < 0 || token.trackPosition >= TRACK_LENGTH) continue;
    let crossedEntryAt = -1;
    for (let step = 1; step <= dice; step += 1) {
      if ((token.trackPosition + step) % TRACK_LENGTH === entry) {
        crossedEntryAt = step;
        break;
      }
    }
    if (crossedEntryAt >= 0) {
      const homeStep = dice - crossedEntryAt;
      if (homeStep <= HOME_STRETCH_LENGTH) {
        moves.push({ tokenId: token.id, status: homeStep === HOME_STRETCH_LENGTH ? 'home' : 'home-stretch', trackPosition: null, homeStep });
      }
    } else {
      moves.push({
        tokenId: token.id,
        status: 'track',
        trackPosition: (token.trackPosition + dice) % TRACK_LENGTH,
        homeStep: 0,
      });
    }
  }
  return moves;
}

export function findPlayer(state: GameState, playerId: number): PlayerState | undefined {
  return state.players.find((player) => player.id === playerId);
}
