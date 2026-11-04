import { legalMoves, isSafeCell } from './rules.js';
import { moveToken } from './engine.js';
import type { GameState } from './types.js';

export interface BotDecision {
  tokenId: number;
  score: number;
}

/**
 * Deterministic one-ply tactical policy. The dice is already rolled by the
 * server and is never influenced by this strategy.
 */
export function chooseBotMove(state: GameState): BotDecision | null {
  if (state.status !== 'active' || state.phase !== 'move' || state.lastDice === null) return null;
  const player = state.players[state.currentPlayerIndex];
  if (!player?.isBot) return null;

  const candidates = legalMoves(state, player, state.lastDice);
  if (candidates.length === 0) return null;

  let best: BotDecision | null = null;
  for (const candidate of candidates) {
    const before = player.tokens.find((token) => token.id === candidate.tokenId)!;
    const afterState = moveToken(state, player.id, candidate.tokenId).state;
    const afterPlayer = afterState.players.find((item) => item.id === player.id)!;
    const after = afterPlayer.tokens.find((token) => token.id === candidate.tokenId)!;

    let score = 0;
    if (before.status === 'base' && after.status === 'track') score += 24;
    if (after.status === 'home-stretch') score += 38 + after.homeStep * 3;
    if (after.status === 'home') score += 110;
    if (after.status === 'track' && after.trackPosition !== null) {
      if (isSafeCell(after.trackPosition)) score += 28;
      const playerIndex = state.players.findIndex((item) => item.id === player.id);\n      const startCell = [0, 13, 39, 26][playerIndex];\n      const progress = (after.trackPosition - startCell + 52) % 52;\n      score += Math.floor((progress * 20) / 52);

      for (const opponent of state.players) {
        if (opponent.id === player.id || opponent.finished) continue;
        for (const enemy of opponent.tokens) {
          if (enemy.status !== 'track' || enemy.trackPosition === null) continue;
          const distance = (after.trackPosition - enemy.trackPosition + 52) % 52;
          if (distance > 0 && distance <= 6) score -= 9;
        }
      }
    }

    const captured = afterState.players
      .filter((item) => item.id !== player.id)
      .reduce((count, opponent) => count + opponent.tokens.filter((token) => {
        const previous = state.players.find((p) => p.id === opponent.id)!.tokens.find((t) => t.id === token.id)!;
        return previous.status === 'track' && token.status === 'base';
      }).length, 0);
    score += captured * 140;

    const ownFinishedBefore = player.tokens.filter((token) => token.status === 'home').length;
    const ownFinishedAfter = afterPlayer.tokens.filter((token) => token.status === 'home').length;
    score += (ownFinishedAfter - ownFinishedBefore) * 90;

    if (afterState.currentPlayerIndex === state.currentPlayerIndex) score += 12;
    if (best === null || score > best.score || (score === best.score && candidate.tokenId < best.tokenId)) {
      best = { tokenId: candidate.tokenId, score };
    }
  }
  return best;
}
