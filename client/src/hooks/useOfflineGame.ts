import { useCallback, useEffect, useRef, useState } from 'react';
import { DICE_SETTLE_MS } from '../animations/index.js';
import {
  chooseBotMove,
  createOfflineGame,
  getControllablePlayer,
  getOfflineLegalTokenIds,
  moveOfflineToken,
  rollOfflineDice,
  type OfflineSetupConfig,
} from '../engine/offlineLudo.js';
import { createOfflineSnlGame, rollOfflineSnlDice } from '../game/index.js';
import type { GameState, PlayerColor } from '../types.js';
import { soundFx } from '../audio/index.js';

const OFFLINE_GAME_STORAGE_KEY = 'dicey:active-offline-game';

interface PersistedOfflineMatch {
  game: GameState;
  config: OfflineSetupConfig;
}

function loadSavedOfflineMatch(): PersistedOfflineMatch | null {
  try {
    const raw = sessionStorage.getItem(OFFLINE_GAME_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedOfflineMatch>;
    if (
      !parsed?.game ||
      !parsed?.config ||
      typeof parsed.game.id !== 'string' ||
      !Array.isArray(parsed.game.players) ||
      parsed.game.phase === 'finished'
    ) {
      sessionStorage.removeItem(OFFLINE_GAME_STORAGE_KEY);
      return null;
    }
    return { game: parsed.game, config: parsed.config };
  } catch {
    return null;
  }
}

function saveOfflineMatch(match: PersistedOfflineMatch | null): void {
  try {
    if (match && match.game.phase !== 'finished') {
      sessionStorage.setItem(OFFLINE_GAME_STORAGE_KEY, JSON.stringify(match));
    } else {
      sessionStorage.removeItem(OFFLINE_GAME_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

interface UseOfflineGameOptions {
  isActiveScreen: boolean;
  isAnimatingMove: boolean;
  setIsAnimatingMove: (animating: boolean) => void;
  setLastDiceByColor: React.Dispatch<React.SetStateAction<Partial<Record<PlayerColor, number>>>>;
  flashBanner: (msg: string) => void;
  clearBanner: () => void;
}

export function useOfflineGame({
  isActiveScreen,
  isAnimatingMove,
  setIsAnimatingMove,
  setLastDiceByColor,
  flashBanner,
  clearBanner,
}: UseOfflineGameOptions) {
  const initialSavedRef = useRef<PersistedOfflineMatch | null | undefined>(undefined);
  if (initialSavedRef.current === undefined) {
    initialSavedRef.current = loadSavedOfflineMatch();
  }

  const [offlineGame, setOfflineGame] = useState<GameState | null>(
    () => initialSavedRef.current?.game ?? null,
  );
  const [lastOfflineConfig, setLastOfflineConfig] = useState<OfflineSetupConfig | null>(
    () => initialSavedRef.current?.config ?? null,
  );
  const [isOfflineRolling, setIsOfflineRolling] = useState(false);

  const offlineRollTimerRef = useRef<number | null>(null);
  const offlineGameIdRef = useRef<string | null>(initialSavedRef.current?.game.id ?? null);
  const offlineGameRef = useRef<GameState | null>(offlineGame);
  offlineGameRef.current = offlineGame;

  useEffect(() => {
    if (offlineGame && lastOfflineConfig && offlineGame.phase !== 'finished') {
      saveOfflineMatch({ game: offlineGame, config: lastOfflineConfig });
    } else {
      saveOfflineMatch(null);
    }
  }, [offlineGame, lastOfflineConfig]);

  const cancelOfflinePendingRoll = useCallback(() => {
    if (offlineRollTimerRef.current !== null) {
      window.clearTimeout(offlineRollTimerRef.current);
      offlineRollTimerRef.current = null;
    }
    setIsOfflineRolling(false);
  }, []);

  useEffect(() => {
    return () => {
      if (offlineRollTimerRef.current !== null) {
        window.clearTimeout(offlineRollTimerRef.current);
      }
    };
  }, []);

  const startOfflineMatch = useCallback(
    (config: OfflineSetupConfig) => {
      soundFx.click();
      cancelOfflinePendingRoll();
      const isSnl = config.gameType === 'snakes_and_ladders';
      const newGame = isSnl
        ? createOfflineSnlGame({
            mode: config.mode,
            playerCount: config.playerCount,
            humanColor: config.humanColor,
            snlEntryRule: config.snlEntryRule ?? 'classic',
          })
        : createOfflineGame(config);
      if (isSnl && config.mode === 'pass-and-play' && Array.isArray(config.playerNames)) {
        newGame.players.forEach((p, idx) => {
          const custom = config.playerNames[idx]?.trim();
          if (custom) p.name = custom;
        });
      }
      offlineGameIdRef.current = newGame.id;
      setLastOfflineConfig(config);
      setOfflineGame(newGame);
      setLastDiceByColor({});
      setIsAnimatingMove(false);
      clearBanner();
    },
    [cancelOfflinePendingRoll, setLastDiceByColor, setIsAnimatingMove, clearBanner],
  );

  const exitOfflineMatch = useCallback(() => {
    cancelOfflinePendingRoll();
    offlineGameIdRef.current = null;
    setOfflineGame(null);
    setIsAnimatingMove(false);
    clearBanner();
  }, [cancelOfflinePendingRoll, setIsAnimatingMove, clearBanner]);

  const executeOfflineMove = useCallback(
    (tokenId: string) => {
      const current = offlineGameRef.current;
      if (!current || current.phase !== 'awaiting_move') return;
      const prevToken = current.players.flatMap((p) => p.tokens).find((t) => t.id === tokenId);
      const stepCount = prevToken ? (prevToken.progress < 0 ? 1 : current.diceValue ?? 1) : 1;
      const moveDurationMs = stepCount === 1 ? 260 : stepCount * 212;

      const outcome = moveOfflineToken(current, tokenId);
      if (outcome.state === current) return;
      offlineGameRef.current = outcome.state;
      setOfflineGame(outcome.state);
      if (outcome.winner) {
        // Winner fanfare plays in GameTableScreen as the victory celebration opens
      } else if (outcome.finishedToken) {
        flashBanner('HOME! BONUS ROLL');
      } else if (outcome.captured) {
        flashBanner('CAPTURED! BONUS ROLL');
      } else if (outcome.landedSafe) {
        window.setTimeout(() => soundFx.safe(), Math.max(180, moveDurationMs - 30));
      } else if (outcome.extraTurn) {
        flashBanner('ROLLED 6! BONUS ROLL');
      }
    },
    [flashBanner],
  );

  const triggerOfflineRoll = useCallback(() => {
    if (
      !offlineGame ||
      offlineGame.phase !== 'awaiting_roll' ||
      isOfflineRolling ||
      isAnimatingMove
    ) {
      return;
    }
    const gameSnapshot = offlineGame;
    const expectedGameId = gameSnapshot.id;
    const activePlayer = gameSnapshot.players[gameSnapshot.currentPlayerIndex];
    const isSnl = gameSnapshot.gameType === 'snakes_and_ladders';

    if (isSnl) {
      const snlResult = rollOfflineSnlDice(gameSnapshot);
      setLastDiceByColor((prev) => ({ ...prev, [activePlayer.color]: snlResult.dice }));
      setIsOfflineRolling(true);
      soundFx.diceRoll();

      if (offlineRollTimerRef.current !== null) {
        window.clearTimeout(offlineRollTimerRef.current);
      }
      offlineRollTimerRef.current = window.setTimeout(() => {
        offlineRollTimerRef.current = null;
        if (offlineGameIdRef.current !== expectedGameId) return;

        setIsOfflineRolling(false);

        if (snlResult.dice === 6 && snlResult.trigger !== 'forfeit') {
          soundFx.six();
        }
        if (snlResult.banner) {
          flashBanner(snlResult.banner);
        }

        setOfflineGame(snlResult.state);
      }, DICE_SETTLE_MS);
      return;
    }

    const result = rollOfflineDice(gameSnapshot);

    // Publish the target face immediately so the 3D die decelerates straight onto it
    setLastDiceByColor((prev) => ({ ...prev, [activePlayer.color]: result.rolledValue }));
    setIsOfflineRolling(true);
    soundFx.diceRoll();

    if (offlineRollTimerRef.current !== null) {
      window.clearTimeout(offlineRollTimerRef.current);
    }
    offlineRollTimerRef.current = window.setTimeout(() => {
      offlineRollTimerRef.current = null;
      if (offlineGameIdRef.current !== expectedGameId) return;

      setIsOfflineRolling(false);

      if (result.rolledValue === 6 && !result.threeSixesForfeit) {
        soundFx.six();
      }
      if (result.threeSixesForfeit) {
        soundFx.forfeit();
        flashBanner('THREE 6s — TURN LOST');
      } else if (result.noLegalMoves && result.bonusRoll) {
        flashBanner('NO MOVES — ROLL AGAIN');
      } else if (result.noLegalMoves) {
        soundFx.noMoves();
        flashBanner('NO MOVES');
      }

      setOfflineGame(result.state);
    }, DICE_SETTLE_MS);
  }, [offlineGame, isOfflineRolling, isAnimatingMove, setLastDiceByColor, flashBanner]);

  // Offline Bot turn & Human single-move auto-play
  useEffect(() => {
    if (!isActiveScreen || !offlineGame || offlineGame.phase === 'finished') return;
    if (isOfflineRolling || isAnimatingMove) return;

    const current = offlineGame.players[offlineGame.currentPlayerIndex];
    if (!current) return;

    if (current.isBot) {
      if (offlineGame.phase === 'awaiting_roll') {
        const tid = window.setTimeout(() => triggerOfflineRoll(), 520);
        return () => window.clearTimeout(tid);
      }
      if (offlineGame.phase === 'awaiting_move') {
        const chosen = chooseBotMove(offlineGame);
        if (chosen) {
          const tid = window.setTimeout(() => executeOfflineMove(chosen), 420);
          return () => window.clearTimeout(tid);
        }
      }
      return;
    }

    // For human players: if only 1 legal move (or all legal tokens are in the yard on a 6), auto-move smoothly
    if (offlineGame.phase === 'awaiting_move' && offlineGame.diceValue !== null) {
      const legalIds = getOfflineLegalTokenIds(offlineGame, offlineGame.diceValue);
      const controllable = getControllablePlayer(offlineGame, current);
      const legalTokens = (controllable?.tokens ?? []).filter((t) => legalIds.includes(t.id));
      const allInYard = legalTokens.length > 0 && legalTokens.every((t) => t.progress === -1);
      if (legalIds.length === 1 || allInYard) {
        const tid = window.setTimeout(() => executeOfflineMove(legalIds[0]), 280);
        return () => window.clearTimeout(tid);
      }
    }
  }, [
    isActiveScreen,
    offlineGame,
    isOfflineRolling,
    isAnimatingMove,
    triggerOfflineRoll,
    executeOfflineMove,
  ]);

  return {
    offlineGame,
    lastOfflineConfig,
    isOfflineRolling,
    startOfflineMatch,
    exitOfflineMatch,
    triggerOfflineRoll,
    executeOfflineMove,
  };
}
