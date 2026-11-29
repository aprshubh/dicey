import type {
  GamePlayer,
  GameState,
  GameType,
  OfflineMode,
  PlayerColor,
  SnlEntryRule,
  TeamId,
  TokensToWin,
} from '../types.ts';

export const BOARD_TRACK_CELLS = 52;
export const OFFLINE_TRACK_LENGTH = 51; // 0..50 = 51 outer steps, turning directly into colored home lane
export const OFFLINE_HOME_LANE_LENGTH = 5; // 51..55
export const OFFLINE_FINISH_PROGRESS = OFFLINE_TRACK_LENGTH + OFFLINE_HOME_LANE_LENGTH; // 56

export const LUDO_RULES = {
  extraTurnOnSix: true,
  extraTurnOnCapture: true,
  extraTurnOnFinish: true,
  threeSixesForfeit: true,
} as const;

export const START_OFFSETS: Record<PlayerColor, number> = {
  red: 0,
  green: 13,
  yellow: 26,
  blue: 39,
};

export const SAFE_GLOBAL_CELLS = new Set([0, 8, 13, 21, 26, 34, 39, 47]);

export interface OfflineSetupConfig {
  gameType?: GameType;
  mode: OfflineMode;
  playerCount: 2 | 3 | 4;
  humanColor: PlayerColor;
  playerNames: string[];
  teamMode?: boolean;
  tokensToWin?: TokensToWin;
  snlEntryRule?: SnlEntryRule;
}

export const teamForColor = (color: PlayerColor): TeamId =>
  color === 'red' || color === 'yellow' ? 1 : 2;

export const areTeammates = (a: GamePlayer, b: GamePlayer, teamMode: boolean): boolean => {
  if (a.id === b.id) return true;
  if (!teamMode) return false;
  return a.teamId !== undefined && a.teamId === b.teamId;
};

export const getControllablePlayer = (state: GameState, player: GamePlayer): GamePlayer | null => {
  if (player.finishRank === 99) return null;
  if (player.finishRank === null) return player;
  if (state.teamMode && player.finishRank === 1 && player.teamId !== undefined) {
    const teammate = state.players.find((p) => p.id !== player.id && p.teamId === player.teamId);
    if (teammate && teammate.finishRank === null) {
      return teammate;
    }
  }
  return null;
};

const getTokensToWin = (state: GameState): TokensToWin =>
  state.tokensToWin === 1 ? 1 : 4;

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
  (START_OFFSETS[color] + progress) % BOARD_TRACK_CELLS;

export const isBlockedByBlockade = (
  player: GamePlayer,
  from: number,
  to: number,
  players: GamePlayer[],
  teamMode = false,
): boolean => {
  const pathStart = from < 0 ? 0 : from + 1;
  for (let progress = pathStart; progress <= to && progress < OFFLINE_TRACK_LENGTH; progress += 1) {
    const cell = globalCellFor(player.color, progress);
    // Safe cells (start squares & star cells) are shared safe zones and never form blockades
    if (SAFE_GLOBAL_CELLS.has(cell)) continue;
    if (teamMode) {
      const teamCounts = new Map<TeamId, number>();
      for (const participant of players) {
        if (participant.id === player.id || areTeammates(player, participant, true)) {
          continue;
        }
        const occupying = participant.tokens.filter(
          (token) =>
            token.progress >= 0 &&
            token.progress < OFFLINE_TRACK_LENGTH &&
            globalCellFor(participant.color, token.progress) === cell,
        ).length;
        if (occupying > 0 && participant.teamId !== undefined) {
          const total = (teamCounts.get(participant.teamId) ?? 0) + occupying;
          if (total >= 2) return true;
          teamCounts.set(participant.teamId, total);
        }
      }
    } else {
      for (const participant of players) {
        if (participant.id === player.id || areTeammates(player, participant, false)) {
          continue;
        }
        const occupying = participant.tokens.filter(
          (token) =>
            token.progress >= 0 &&
            token.progress < OFFLINE_TRACK_LENGTH &&
            globalCellFor(participant.color, token.progress) === cell,
        ).length;
        if (occupying >= 2) return true;
      }
    }
  }
  return false;
};

const cloneGame = (state: GameState): GameState => ({
  ...state,
  players: state.players.map((p) => ({
    ...p,
    tokens: p.tokens.map((t) => ({ ...t })),
  })),
});

export const createOfflineGame = (config: OfflineSetupConfig): GameState => {
  const teamMode = Boolean(config.teamMode);
  const effectiveCount: 2 | 3 | 4 = teamMode ? 4 : config.playerCount;
  const tokensToWin: TokensToWin = config.tokensToWin === 1 ? 1 : 4;
  const seatColors = getColorsForSetup(effectiveCount, config.humanColor);
  const players: GamePlayer[] = seatColors.map((color, idx) => {
    const isBot = config.mode === 'vs-computer' && idx > 0;
    const defaultName = isBot
      ? `Bot ${idx}`
      : config.mode === 'vs-computer'
        ? 'You'
        : `Player ${idx + 1}`;
    const customName = config.mode === 'pass-and-play' ? config.playerNames[idx]?.trim() : '';
    const id = `offline-${color}`;

    return {
      id,
      name: customName || defaultName,
      color,
      ...(teamMode ? { teamId: teamForColor(color) } : {}),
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
    gameType: 'ludo',
    players,
    currentPlayerIndex: 0,
    phase: 'awaiting_roll',
    diceValue: null,
    consecutiveSixes: 0,
    winnerId: null,
    winnerTeamId: null,
    teamMode,
    tokensToWin,
    revision: 0,
    turnExpiresAt: null,
  };
};

export const getLegalTokenIdsForGame = (
  state: GameState,
  playerId: string,
  diceValue: number,
): string[] => {
  if (state.phase !== 'awaiting_move' || state.winnerId) return [];
  const player = state.players[state.currentPlayerIndex];
  if (!player || player.id !== playerId) return [];
  const controllable = getControllablePlayer(state, player);
  if (!controllable) return [];
  const teamMode = Boolean(state.teamMode);

  return controllable.tokens
    .filter((token) => {
      if (token.progress === -1) {
        if (diceValue !== 6) return false;
        return !isBlockedByBlockade(controllable, -1, 0, state.players, teamMode);
      }
      if (token.progress >= OFFLINE_FINISH_PROGRESS) return false;
      const target = token.progress + diceValue;
      if (target > OFFLINE_FINISH_PROGRESS) return false;
      if (isBlockedByBlockade(controllable, token.progress, target, state.players, teamMode)) {
        return false;
      }
      return true;
    })
    .map((t) => t.id);
};

export const getOfflineLegalTokenIds = (state: GameState, diceValue: number): string[] => {
  const player = state.players[state.currentPlayerIndex];
  if (!player) return [];
  return getLegalTokenIdsForGame(state, player.id, diceValue);
};

const nextActiveIndex = (state: GameState): number => {
  for (let offset = 1; offset <= state.players.length; offset += 1) {
    const idx = (state.currentPlayerIndex + offset) % state.players.length;
    if (getControllablePlayer(state, state.players[idx]) !== null) return idx;
  }
  return state.currentPlayerIndex;
};

export const rollOfflineDice = (
  state: GameState,
  forcedRoll?: number,
): {
  state: GameState;
  rolledValue: number;
  threeSixesForfeit: boolean;
  noLegalMoves: boolean;
  bonusRoll: boolean;
} => {
  const activePlayer = state.players[state.currentPlayerIndex];
  if (
    state.phase !== 'awaiting_roll' ||
    state.winnerId !== null ||
    !activePlayer ||
    getControllablePlayer(state, activePlayer) === null
  ) {
    return {
      state,
      rolledValue: 0,
      threeSixesForfeit: false,
      noLegalMoves: false,
      bonusRoll: false,
    };
  }
  if (
    forcedRoll !== undefined &&
    (!Number.isInteger(forcedRoll) || forcedRoll < 1 || forcedRoll > 6)
  ) {
    return {
      state,
      rolledValue: 0,
      threeSixesForfeit: false,
      noLegalMoves: false,
      bonusRoll: false,
    };
  }

  const rolledValue = forcedRoll ?? Math.floor(Math.random() * 6) + 1;
  const next = cloneGame(state);
  const roller = next.players[next.currentPlayerIndex];
  next.diceValue = rolledValue;
  next.consecutiveSixes = rolledValue === 6 ? next.consecutiveSixes + 1 : 0;
  next.revision += 1;
  next.lastRoll = {
    playerId: roller.id,
    color: roller.color,
    value: rolledValue,
    rollId: next.revision,
  };

  if (LUDO_RULES.threeSixesForfeit && next.consecutiveSixes >= 3) {
    next.currentPlayerIndex = nextActiveIndex(next);
    next.phase = 'awaiting_roll';
    next.diceValue = null;
    next.consecutiveSixes = 0;
    return {
      state: next,
      rolledValue,
      threeSixesForfeit: true,
      noLegalMoves: true,
      bonusRoll: false,
    };
  }

  next.phase = 'awaiting_move';
  const legal = getOfflineLegalTokenIds(next, rolledValue);
  if (legal.length === 0) {
    if (rolledValue === 6 && LUDO_RULES.extraTurnOnSix) {
      next.phase = 'awaiting_roll';
      next.diceValue = null;
      return {
        state: next,
        rolledValue,
        threeSixesForfeit: false,
        noLegalMoves: true,
        bonusRoll: true,
      };
    }
    next.currentPlayerIndex = nextActiveIndex(next);
    next.phase = 'awaiting_roll';
    next.diceValue = null;
    next.consecutiveSixes = 0;
    return {
      state: next,
      rolledValue,
      threeSixesForfeit: false,
      noLegalMoves: true,
      bonusRoll: false,
    };
  }

  return {
    state: next,
    rolledValue,
    threeSixesForfeit: false,
    noLegalMoves: false,
    bonusRoll: false,
  };
};

export const moveOfflineToken = (state: GameState, tokenId: string): OfflineMoveOutcome => {
  if (state.phase !== 'awaiting_move' || state.diceValue === null || state.winnerId) {
    return {
      state,
      captured: false,
      finishedToken: false,
      landedSafe: false,
      extraTurn: false,
      winner: null,
    };
  }

  const diceValue = state.diceValue;
  const legal = getOfflineLegalTokenIds(state, diceValue);
  if (!legal.includes(tokenId)) {
    return {
      state,
      captured: false,
      finishedToken: false,
      landedSafe: false,
      extraTurn: false,
      winner: null,
    };
  }

  const next = cloneGame(state);
  const mover = next.players[next.currentPlayerIndex];
  const owner = getControllablePlayer(next, mover);
  const token = owner?.tokens.find((t) => t.id === tokenId);
  if (!owner || !token) {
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

  const teamMode = Boolean(next.teamMode);
  let captured = false;
  let landedSafe = false;

  if (to < OFFLINE_TRACK_LENGTH) {
    const targetCell = globalCellFor(owner.color, to);
    landedSafe = SAFE_GLOBAL_CELLS.has(targetCell);

    if (!landedSafe) {
      if (teamMode) {
        const oppByTeam = new Map<TeamId, Array<GamePlayer['tokens'][number]>>();
        for (const opp of next.players) {
          if (areTeammates(owner, opp, true) || opp.teamId === undefined) continue;
          const oppTokensHere = opp.tokens.filter(
            (t) =>
              t.progress >= 0 &&
              t.progress < OFFLINE_TRACK_LENGTH &&
              globalCellFor(opp.color, t.progress) === targetCell
          );
          if (oppTokensHere.length > 0) {
            const list = oppByTeam.get(opp.teamId) ?? [];
            list.push(...oppTokensHere);
            oppByTeam.set(opp.teamId, list);
          }
        }
        // Single opposing-team token gets captured; 2+ combined teammate tokens form a safe pair
        for (const list of oppByTeam.values()) {
          if (list.length === 1) {
            list[0].progress = -1;
            captured = true;
          }
        }
      } else {
        for (const opp of next.players) {
          if (areTeammates(owner, opp, false)) continue;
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
  }

  const finishedToken = to === OFFLINE_FINISH_PROGRESS;
  next.revision += 1;

  const finishedCount = owner.tokens.filter((t) => t.progress === OFFLINE_FINISH_PROGRESS).length;
  if (finishedCount >= getTokensToWin(next)) {
    owner.finishRank = 1;
    if (!teamMode) {
      next.winnerId = owner.id;
      next.phase = 'finished';
      next.diceValue = null;
      return {
        state: next,
        captured,
        finishedToken,
        landedSafe,
        extraTurn: false,
        winner: owner,
      };
    }

    const teamMembers = next.players.filter(
      (p) => p.teamId === owner.teamId,
    );
    if (teamMembers.length > 0 && teamMembers.every((p) => p.finishRank === 1)) {
      next.winnerId = mover.id;
      next.winnerTeamId = owner.teamId ?? null;
      next.phase = 'finished';
      next.diceValue = null;
      return {
        state: next,
        captured,
        finishedToken,
        landedSafe,
        extraTurn: false,
        winner: mover,
      };
    }
  }

  const extraTurn =
    (LUDO_RULES.extraTurnOnSix && diceValue === 6) ||
    (LUDO_RULES.extraTurnOnCapture && captured) ||
    (LUDO_RULES.extraTurnOnFinish && finishedToken);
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

  const currentPlayer = state.players[state.currentPlayerIndex];
  const player = currentPlayer ? getControllablePlayer(state, currentPlayer) : null;
  if (!player) return legal[0];
  const teamMode = Boolean(state.teamMode);
  const isQuickMode = getTokensToWin(state) === 1;
  const hasActiveToken = player.tokens.some(
    (t) => t.progress >= 0 && t.progress < OFFLINE_FINISH_PROGRESS,
  );

  const isThreatenedAt = (globalCell: number): boolean => {
    if (SAFE_GLOBAL_CELLS.has(globalCell)) return false;
    for (const opp of state.players) {
      if (areTeammates(player, opp, teamMode)) continue;
      for (const ot of opp.tokens) {
        if (ot.progress < 0 || ot.progress >= OFFLINE_TRACK_LENGTH) continue;
        const oppCell = globalCellFor(opp.color, ot.progress);
        const dist = (globalCell - oppCell + 52) % 52;
        if (dist >= 1 && dist <= 6 && ot.progress + dist < OFFLINE_TRACK_LENGTH) return true;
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
      score += isQuickMode && hasActiveToken ? 5 : 48;
    }

    // 4. Capture check & Safe cell check
    if (to < OFFLINE_TRACK_LENGTH) {
      const targetCell = globalCellFor(player.color, to);
      if (SAFE_GLOBAL_CELLS.has(targetCell)) {
        if (from !== -1) {
          score += 42;
        }
      } else {
        if (teamMode) {
          const oppByTeam = new Map<TeamId, number>();
          for (const opp of state.players) {
            if (areTeammates(player, opp, true) || opp.teamId === undefined) continue;
            const oppCount = opp.tokens.filter(
              (ot) =>
                ot.progress >= 0 &&
                ot.progress < OFFLINE_TRACK_LENGTH &&
                globalCellFor(opp.color, ot.progress) === targetCell
            ).length;
            if (oppCount > 0) {
              oppByTeam.set(opp.teamId, (oppByTeam.get(opp.teamId) ?? 0) + oppCount);
            }
          }
          for (const count of oppByTeam.values()) {
            if (count === 1) {
              score += 115;
            }
          }
        } else {
          for (const opp of state.players) {
            if (areTeammates(player, opp, false)) continue;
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

    // 6. Prefer advancing further tokens (strongly prioritize lead token in 1-goti quick mode)
    if (isQuickMode && from >= 0) {
      score += 25 + Math.max(0, to) * 1.2;
    } else {
      score += Math.max(0, to) * 0.45;
    }
    // Tiny tie-breaker randomness so bot doesn't feel robotic
    score += Math.random() * 2;

    if (score > bestScore) {
      bestScore = score;
      bestId = tokenId;
    }
  }

  return bestId;
};
