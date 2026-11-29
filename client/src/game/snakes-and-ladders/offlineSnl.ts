import type {
  GamePlayer,
  GameState,
  OfflineMode,
  PlayerColor,
  SnlEntryRule,
} from '../../types.js';
import { SNL_BOARD_SIZE, SNL_LADDERS_MAP, SNL_SNAKES_MAP } from './snl.constants.js';

const COLOR_ORDER: PlayerColor[] = ['red', 'green', 'yellow', 'blue'];
const OPPOSITE_COLOR: Record<PlayerColor, PlayerColor> = {
  red: 'yellow',
  green: 'blue',
  yellow: 'red',
  blue: 'green',
};

const COLOR_LABEL: Record<PlayerColor, string> = {
  red: 'Red',
  green: 'Green',
  yellow: 'Yellow',
  blue: 'Blue',
};

const cloneState = (state: GameState): GameState => ({
  ...state,
  players: state.players.map((player) => ({
    ...player,
    tokens: player.tokens.map((token) => ({ ...token })),
  })),
  lastRoll: state.lastRoll ? { ...state.lastRoll } : null,
  lastSnlMove: state.lastSnlMove ? { ...state.lastSnlMove } : null,
});

const randomDice = (): number => Math.floor(Math.random() * 6) + 1;

export interface OfflineSnlConfig {
  mode: OfflineMode;
  playerCount: 2 | 3 | 4;
  humanColor: PlayerColor;
  snlEntryRule: SnlEntryRule;
}

const getSeatColors = (playerCount: 2 | 3 | 4, humanColor: PlayerColor): PlayerColor[] => {
  if (playerCount === 2) {
    return [humanColor, OPPOSITE_COLOR[humanColor]];
  }
  const startIdx = COLOR_ORDER.indexOf(humanColor);
  const rotated = [...COLOR_ORDER.slice(startIdx), ...COLOR_ORDER.slice(0, startIdx)];
  return rotated.slice(0, playerCount);
};

export const createOfflineSnlGame = (config: OfflineSnlConfig): GameState => {
  const colors = getSeatColors(config.playerCount, config.humanColor);
  const players: GamePlayer[] = colors.map((color, idx) => {
    const isBot = config.mode === 'vs-computer' && idx > 0;
    const name =
      config.mode === 'vs-computer'
        ? idx === 0
          ? 'You'
          : `Bot ${idx}`
        : `${COLOR_LABEL[color]} Player`;
    const id = `snl-${color}`;
    return {
      id,
      name,
      color,
      isBot,
      tokens: [{ id: `${id}:token:1`, progress: 0 }],
      finishRank: null,
    };
  });

  return {
    id: `offline-snl-${Date.now()}`,
    gameType: 'snakes_and_ladders',
    players,
    currentPlayerIndex: 0,
    phase: 'awaiting_roll',
    diceValue: null,
    lastRoll: null,
    lastSnlMove: null,
    consecutiveSixes: 0,
    winnerId: null,
    winnerTeamId: null,
    teamMode: false,
    tokensToWin: 1,
    snlEntryRule: config.snlEntryRule,
    revision: 0,
    turnExpiresAt: null,
  };
};

export interface OfflineSnlRollOutcome {
  state: GameState;
  dice: number;
  banner: string | null;
  trigger: 'none' | 'ladder' | 'snake' | 'overshoot' | 'locked' | 'forfeit';
  won: boolean;
}

export const rollOfflineSnlDice = (
  state: GameState,
  forcedDice?: number,
): OfflineSnlRollOutcome => {
  const next = cloneState(state);
  const active = next.players[next.currentPlayerIndex];
  const token = active.tokens[0];
  const dice = forcedDice ?? randomDice();
  const rollId = (next.lastRoll?.rollId ?? 0) + 1;

  next.lastRoll = {
    playerId: active.id,
    color: active.color,
    value: dice,
    rollId,
  };

  const advanceTurn = () => {
    next.currentPlayerIndex = (next.currentPlayerIndex + 1) % next.players.length;
    next.phase = 'awaiting_roll';
    next.diceValue = null;
    next.consecutiveSixes = 0;
  };

  // Three consecutive 6s forfeit
  const consecutiveSixes = dice === 6 ? next.consecutiveSixes + 1 : 0;
  if (consecutiveSixes >= 3) {
    next.lastSnlMove = {
      playerId: active.id,
      tokenId: token.id,
      from: token.progress,
      steppedTo: token.progress,
      finalTo: token.progress,
      trigger: 'forfeit',
      rollId,
    };
    advanceTurn();
    next.revision += 1;
    return {
      state: next,
      dice,
      banner: `${active.name} rolled three 6s — turn forfeited!`,
      trigger: 'forfeit',
      won: false,
    };
  }

  const from = token.progress;
  const entryRule: SnlEntryRule = next.snlEntryRule === 'open_on_six' ? 'open_on_six' : 'classic';

  if (from === 0 && entryRule === 'open_on_six') {
    if (dice !== 1 && dice !== 6) {
      next.lastSnlMove = {
        playerId: active.id,
        tokenId: token.id,
        from: 0,
        steppedTo: 0,
        finalTo: 0,
        trigger: 'locked',
        rollId,
      };
      advanceTurn();
      next.revision += 1;
      return {
        state: next,
        dice,
        banner: `${active.name} needs 1 or 6 to enter!`,
        trigger: 'locked',
        won: false,
      };
    }
    token.progress = 1;
    next.lastSnlMove = {
      playerId: active.id,
      tokenId: token.id,
      from: 0,
      steppedTo: 1,
      finalTo: 1,
      trigger: 'none',
      rollId,
    };
    if (dice === 6) {
      next.consecutiveSixes = consecutiveSixes;
      next.phase = 'awaiting_roll';
      next.diceValue = null;
    } else {
      advanceTurn();
    }
    next.revision += 1;
    return {
      state: next,
      dice,
      banner: dice === 6 ? `${active.name} entered & gets a bonus roll!` : null,
      trigger: 'none',
      won: false,
    };
  }

  const target = from + dice;
  if (target > SNL_BOARD_SIZE) {
    next.lastSnlMove = {
      playerId: active.id,
      tokenId: token.id,
      from,
      steppedTo: from,
      finalTo: from,
      trigger: 'overshoot',
      rollId,
    };
    if (dice === 6) {
      next.consecutiveSixes = consecutiveSixes;
      next.phase = 'awaiting_roll';
      next.diceValue = null;
    } else {
      advanceTurn();
    }
    next.revision += 1;
    return {
      state: next,
      dice,
      banner: `${active.name} needs exact ${SNL_BOARD_SIZE - from} to win!`,
      trigger: 'overshoot',
      won: false,
    };
  }

  let finalSquare = target;
  let trigger: 'none' | 'ladder' | 'snake' = 'none';
  let banner: string | null = null;

  if (SNL_LADDERS_MAP[target] !== undefined) {
    finalSquare = SNL_LADDERS_MAP[target];
    trigger = 'ladder';
    banner = `${active.name} climbed ladder ${target} → ${finalSquare}!`;
  } else if (SNL_SNAKES_MAP[target] !== undefined) {
    finalSquare = SNL_SNAKES_MAP[target];
    trigger = 'snake';
    banner = `${active.name} bitten by snake ${target} → ${finalSquare}!`;
  }

  token.progress = finalSquare;
  next.lastSnlMove = {
    playerId: active.id,
    tokenId: token.id,
    from,
    steppedTo: target,
    finalTo: finalSquare,
    trigger,
    rollId,
  };

  if (finalSquare >= SNL_BOARD_SIZE) {
    active.finishRank = 1;
    next.winnerId = active.id;
    next.phase = 'finished';
    next.diceValue = null;
    next.consecutiveSixes = 0;
    next.revision += 1;
    return {
      state: next,
      dice,
      banner: `${active.name} reached 100 and won!`,
      trigger,
      won: true,
    };
  }

  if (dice === 6) {
    next.consecutiveSixes = consecutiveSixes;
    next.phase = 'awaiting_roll';
    next.diceValue = null;
    if (!banner) banner = `${active.name} rolled a 6 — bonus roll!`;
  } else {
    advanceTurn();
  }

  next.revision += 1;
  return {
    state: next,
    dice,
    banner,
    trigger,
    won: false,
  };
};
