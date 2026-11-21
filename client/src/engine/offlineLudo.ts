import type { GamePlayer, GameState, OfflineMode, PlayerColor } from '../types.js';

export const OFFLINE_TRACK_LENGTH = 51; // 0..50 = 51 outer steps, turning directly into colored home lane
export const OFFLINE_HOME_LANE_LENGTH = 5; // 51..55
export const OFFLINE_FINISH_PROGRESS = OFFLINE_TRACK_LENGTH + OFFLINE_HOME_LANE_LENGTH; // 56

export const START_OFFSETS: Record<PlayerColor, number> = {
  red: 0,
  green: 13,
  yellow: 26,
  blue: 39,
};

export const SAFE_GLOBAL_CELLS = new Set([0, 8, 13, 21, 26, 34, 39, 47]);

export interface OfflineSetupConfig {
  mode: OfflineMode;
  playerCount: 2 | 3 | 4;
  humanColor: PlayerColor;
  playerNames: string[];
}

export interface OfflineMoveOutcome {
  state: GameState;
  captured: boolean;
  finishedToken: boolean;
  landedSafe: boolean;
  extraTurn: boolean;
  winner: GamePlayer | null;
}

const OPPOSITE_COLOR: Record<PlayerColor, PlayerColor> = {
  red: 'yellow',
  yellow: 'red',
  green: 'blue',
  blue: 'green',
};

const CLOCKWISE_ORDER: PlayerColor[] = ['red', 'green', 'yellow', 'blue'];

const getColorsForSetup = (count: 2 | 3 | 4, primaryColor: PlayerColor): PlayerColor[] => {
  if (count === 2) {
    return [primaryColor, OPPOSITE_COLOR[primaryColor]];
  }
  const startIdx = CLOCKWISE_ORDER.indexOf(primaryColor);
  const rotated = [
    ...CLOCKWISE_ORDER.slice(startIdx),
    ...CLOCKWISE_ORDER.slice(0, startIdx),
  ];
  return rotated.slice(0, count);
};

export const globalCellFor = (color: PlayerColor, progress: number): number =>
  (START_OFFSETS[color] + progress) % 52;

const cloneGame = (state: GameState): GameState => ({
  ...state,
  players: state.players.map((p) => ({
    ...p,
    tokens: p.tokens.map((t) => ({ ...t })),
  })),
});

export const createOfflineGame = (config: OfflineSetupConfig): GameState => {
  const seatColors = getColorsForSetup(config.playerCount, config.humanColor);
  const players: GamePlayer[] = seatColors.map((color, idx) => {
    const isBot = config.mode === 'vs-computer' && idx > 0;
    const defaultName = isBot
      ? `Bot ${idx}`
      : config.mode === 'vs-computer'
        ? 'You'
        : `Player ${idx + 1}`;
    const customName = config.playerNames[idx]?.trim();
    const id = `offline-${color}`;

    return {
      id,
      name: customName || defaultName,
      color,
      isBot,
      finishRank: null,
      tokens: Array.from({ length: 4 }, (_, tIdx) => ({
        id: `${id}:token:${tIdx + 1}`,
        progress: -1,
      })),
    };
  });

  return {
    id: `offline-${Date.now()}`,
    players,
    currentPlayerIndex: 0,
    phase: 'awaiting_roll',
    diceValue: null,
    consecutiveSixes: 0,
    winnerId: null,
    revision: 0,
    turnExpiresAt: null,
  };
};

export const getOfflineLegalTokenIds = (state: GameState, diceValue: number): string[] => {
  if (state.phase !== 'awaiting_move' || state.winnerId) return [];
  const player = state.players[state.currentPlayerIndex];
  if (!player || player.finishRank !== null) return [];

  return player.tokens
    .filter((token) => {
      if (token.progress === -1) {
        return diceValue === 6;
      }
      if (token.progress >= OFFLINE_FINISH_PROGRESS) return false;
      return token.progress + diceValue <= OFFLINE_FINISH_PROGRESS;
    })
    .map((t) => t.id);
};

const nextActiveIndex = (state: GameState): number => {
  for (let offset = 1; offset <= state.players.length; offset += 1) {
    const idx = (state.currentPlayerIndex + offset) % state.players.length;
    if (state.players[idx].finishRank === null) return idx;
  }
  return state.currentPlayerIndex;
};

export const rollOfflineDice = (state: GameState): {
  state: GameState;
  rolledValue: number;
  threeSixesForfeit: boolean;
  noLegalMoves: boolean;
} => {
  const rolledValue = Math.floor(Math.random() * 6) + 1;
  const next = cloneGame(state);
  next.diceValue = rolledValue;
  next.consecutiveSixes = rolledValue === 6 ? next.consecutiveSixes + 1 : 0;
  next.revision += 1;

  if (next.consecutiveSixes >= 3) {
    next.currentPlayerIndex = nextActiveIndex(next);
    next.phase = 'awaiting_roll';
    next.diceValue = null;
    next.consecutiveSixes = 0;
    return { state: next, rolledValue, threeSixesForfeit: true, noLegalMoves: true };
  }

  next.phase = 'awaiting_move';
  const legal = getOfflineLegalTokenIds(next, rolledValue);
  if (legal.length === 0) {
    next.currentPlayerIndex = nextActiveIndex(next);
    next.phase = 'awaiting_roll';
    next.diceValue = null;
    next.consecutiveSixes = 0;
    return { state: next, rolledValue, threeSixesForfeit: false, noLegalMoves: true };
  }

  return { state: next, rolledValue, threeSixesForfeit: false, noLegalMoves: false };
};

export const moveOfflineToken = (state: GameState, tokenId: string): OfflineMoveOutcome => {
  const next = cloneGame(state);
  const player = next.players[next.currentPlayerIndex];
  const diceValue = next.diceValue ?? 1;
  const token = player.tokens.find((t) => t.id === tokenId);
  if (!token) {
    return {
      state,
      captured: false,
      finishedToken: false,
      landedSafe: false,
      extraTurn: false,
      winner: null,
    };
  }

  const from = token.progress;
  const to = from === -1 ? 0 : from + diceValue;
  token.progress = to;

  let captured = false;
  let landedSafe = false;

  if (to < OFFLINE_TRACK_LENGTH) {
    const targetCell = globalCellFor(player.color, to);
    landedSafe = SAFE_GLOBAL_CELLS.has(targetCell);

    if (!landedSafe) {
      for (const opp of next.players) {
        if (opp.id === player.id) continue;
        const oppTokensHere = opp.tokens.filter(
          (t) =>
            t.progress >= 0 &&
            t.progress < OFFLINE_TRACK_LENGTH &&
            globalCellFor(opp.color, t.progress) === targetCell
        );
        // Single opponent token gets captured; 2+ stacked tokens form a safe pair
        if (oppTokensHere.length === 1) {
          oppTokensHere[0].progress = -1;
          captured = true;
        }
      }
    }
  }

  const finishedToken = to === OFFLINE_FINISH_PROGRESS;
  next.revision += 1;

  if (player.tokens.every((t) => t.progress === OFFLINE_FINISH_PROGRESS)) {
    player.finishRank = 1;
    next.winnerId = player.id;
    next.phase = 'finished';
    next.diceValue = null;
    return {
      state: next,
      captured,
      finishedToken,
      landedSafe,
      extraTurn: false,
      winner: player,
    };
  }

  const extraTurn = diceValue === 6 || captured || finishedToken;
  if (extraTurn) {
    next.phase = 'awaiting_roll';
    next.diceValue = null;
  } else {
    next.currentPlayerIndex = nextActiveIndex(next);
    next.phase = 'awaiting_roll';
    next.diceValue = null;
    next.consecutiveSixes = 0;
  }

  return {
    state: next,
    captured,
    finishedToken,
    landedSafe,
    extraTurn,
    winner: null,
  };
};

// Smart Bot AI heuristic
export const chooseBotMove = (state: GameState): string | null => {
  if (state.phase !== 'awaiting_move' || state.diceValue === null) return null;
  const dice = state.diceValue;
  const legal = getOfflineLegalTokenIds(state, dice);
  if (legal.length === 0) return null;
  if (legal.length === 1) return legal[0];

  const player = state.players[state.currentPlayerIndex];

  const isThreatenedAt = (globalCell: number): boolean => {
    if (SAFE_GLOBAL_CELLS.has(globalCell)) return false;
    for (const opp of state.players) {
      if (opp.id === player.id) continue;
      for (const ot of opp.tokens) {
        if (ot.progress < 0 || ot.progress >= OFFLINE_TRACK_LENGTH) continue;
        const oppCell = globalCellFor(opp.color, ot.progress);
        const dist = (globalCell - oppCell + 52) % 52;
        if (dist >= 1 && dist <= 6) return true;
      }
    }
    return false;
  };

  let bestId = legal[0];
  let bestScore = -Infinity;

  for (const tokenId of legal) {
    const token = player.tokens.find((t) => t.id === tokenId)!;
    const from = token.progress;
    const to = from === -1 ? 0 : from + dice;
    let score = 0;

    // 1. Finishing into HOME
    if (to === OFFLINE_FINISH_PROGRESS) {
      score += 140;
    }

    // 2. Entering Home Stretch
    if (from < OFFLINE_TRACK_LENGTH && to >= OFFLINE_TRACK_LENGTH) {
      score += 60;
    }

    // 3. Deploying from Yard on a 6
    if (from === -1 && to === 0) {
      score += 48;
    }

    // 4. Capture check & Safe cell check
    if (to < OFFLINE_TRACK_LENGTH) {
      const targetCell = globalCellFor(player.color, to);
      if (SAFE_GLOBAL_CELLS.has(targetCell)) {
        score += 42;
      } else {
        for (const opp of state.players) {
          if (opp.id === player.id) continue;
          const oppCount = opp.tokens.filter(
            (ot) =>
              ot.progress >= 0 &&
              ot.progress < OFFLINE_TRACK_LENGTH &&
              globalCellFor(opp.color, ot.progress) === targetCell
          ).length;
          if (oppCount === 1) {
            score += 115;
          }
        }
        if (isThreatenedAt(targetCell)) {
          score -= 22;
        }
      }
    }

    // 5. Escaping immediate danger
    if (from >= 0 && from < OFFLINE_TRACK_LENGTH) {
      const currentCell = globalCellFor(player.color, from);
      if (isThreatenedAt(currentCell)) {
        score += 55;
      }
      if (SAFE_GLOBAL_CELLS.has(currentCell) && to < OFFLINE_TRACK_LENGTH) {
        score -= 14;
      }
    }

    // 6. Prefer advancing further tokens slightly
    score += Math.max(0, to) * 0.45;
    // Tiny tie-breaker randomness so bot doesn't feel robotic
    score += Math.random() * 2;

    if (score > bestScore) {
      bestScore = score;
      bestId = tokenId;
    }
  }

  return bestId;
};
