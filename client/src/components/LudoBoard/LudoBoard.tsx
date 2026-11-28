import React, { useEffect, useMemo, useRef, useState } from 'react';
import { OFFLINE_TRACK_LENGTH } from '../../engine/offlineLudo.js';
import type { GameState, PlayerColor } from '../../types.js';
import { soundFx } from '../../utils/sound.js';
import { BoardGrid } from './BoardGrid.js';
import { BoardTokens, type TokenRenderEntry } from './BoardTokens.js';
import {
  BOARD_PERSPECTIVE,
  CLUSTER_OFFSETS,
  COLOR_PALETTE,
  HOME_PATHS,
  SAFE_CELLS,
  START_OFFSET,
  TRACK_PATH,
  getFinishSlotPixelCoords,
} from './board.constants.js';
import { getBoardCoords, legalMovesForOnline } from './board.coordinates.js';

export {
  BOARD_PERSPECTIVE,
  COLOR_PALETTE,
  HOME_PATHS,
  SAFE_CELLS,
  START_OFFSET,
  TRACK_PATH,
  getBoardCoords,
  legalMovesForOnline,
};

export interface LudoBoardProps {
  game: GameState;
  legal: Set<string>;
  disabled: boolean;
  trackLength?: number;
  perspectiveColor?: PlayerColor;
  onMove: (tokenId: string) => void;
  onAnimatingChange?: (animating: boolean) => void;
}

export const LudoBoard: React.FC<LudoBoardProps> = ({
  game,
  legal,
  disabled,
  trackLength = OFFLINE_TRACK_LENGTH,
  perspectiveColor = 'blue',
  onMove,
  onAnimatingChange,
}) => {
  const rotation = BOARD_PERSPECTIVE[perspectiveColor].rotation;
  const finishProgress = trackLength + 5;
  const currentPlayer = game.players[game.currentPlayerIndex];

  // Track visual progress for step-by-step hopping animation
  const [visualProgress, setVisualProgress] = useState<Record<string, number>>(() => {
    const init: Record<string, number> = {};
    for (const p of game.players) {
      for (const t of p.tokens) init[t.id] = t.progress;
    }
    return init;
  });
  const [hoppingTokenId, setHoppingTokenId] = useState<string | null>(null);
  const [hoppingStep, setHoppingStep] = useState<number>(0);
  const [capturedTokenIds, setCapturedTokenIds] = useState<Set<string>>(() => new Set());
  const visualRef = useRef<Record<string, number>>(visualProgress);
  const gameRef = useRef<GameState>(game);
  const gameIdRef = useRef<string>(game.id);
  const timersRef = useRef<number[]>([]);

  gameRef.current = game;

  // Only re-run hop animation when token positions or game.id actually change (never on dice/turn/WS updates!)
  const positionsKey = useMemo(
    () =>
      `${game.id}|${game.players
        .map((p) => `${p.id}:${p.tokens.map((t) => t.progress).join(',')}`)
        .join('|')}`,
    [game.id, game.players],
  );

  useEffect(() => {
    visualRef.current = visualProgress;
  }, [visualProgress]);

  useEffect(() => {
    const currentGame = gameRef.current;
    const clearTimers = () => {
      timersRef.current.forEach((id) => window.clearTimeout(id));
      timersRef.current = [];
    };

    // Reset immediately when starting a new game
    if (gameIdRef.current !== currentGame.id) {
      clearTimers();
      gameIdRef.current = currentGame.id;
      const fresh: Record<string, number> = {};
      for (const p of currentGame.players) {
        for (const t of p.tokens) fresh[t.id] = t.progress;
      }
      visualRef.current = fresh;
      setVisualProgress(fresh);
      setHoppingTokenId(null);
      setCapturedTokenIds(new Set());
      onAnimatingChange?.(false);
      return;
    }

    // Find tokens whose target progress changed
    const advances: Array<{ id: string; from: number; to: number }> = [];
    const captures: Array<{ id: string; from: number; to: number }> = [];

    for (const p of currentGame.players) {
      for (const t of p.tokens) {
        const cur = visualRef.current[t.id];
        if (cur === undefined) {
          visualRef.current[t.id] = t.progress;
          continue;
        }
        if (t.progress > cur) {
          advances.push({ id: t.id, from: cur, to: t.progress });
        } else if (t.progress < cur) {
          captures.push({ id: t.id, from: cur, to: t.progress });
        }
      }
    }

    if (advances.length === 0 && captures.length === 0) {
      setHoppingTokenId(null);
      onAnimatingChange?.(false);
      return;
    }

    clearTimers();
    onAnimatingChange?.(true);

    let totalDuration = 0;

    for (const adv of advances) {
      const steps: number[] = [];
      if (adv.from === -1) {
        steps.push(0);
      } else {
        for (let s = adv.from + 1; s <= adv.to; s += 1) {
          steps.push(s);
        }
      }

      const STEP_MS = 195;
      steps.forEach((stepProgress, idx) => {
        const delay = idx * STEP_MS;
        const tid = window.setTimeout(() => {
          setHoppingTokenId(adv.id);
          setHoppingStep((n) => n + 1);
          if (stepProgress >= finishProgress) {
            soundFx.home();
          } else {
            soundFx.step(idx);
          }
          setVisualProgress((prev) => ({ ...prev, [adv.id]: stepProgress }));
        }, delay);
        timersRef.current.push(tid);
      });

      totalDuration = Math.max(totalDuration, steps.length * STEP_MS);
    }

    let maxCaptureEnd = totalDuration + 120;

    if (captures.length > 0) {
      const captureStartDelay = Math.max(0, totalDuration - 20);
      const startTid = window.setTimeout(() => {
        soundFx.capture();
        setCapturedTokenIds(new Set(captures.map((c) => c.id)));
      }, captureStartDelay);
      timersRef.current.push(startTid);

      for (const cap of captures) {
        // Walk backwards step-by-step all the way along the track to 0, then into yard (-1)
        const backSteps: number[] = [];
        for (let s = cap.from - 1; s >= 0; s -= 1) {
          backSteps.push(s);
        }
        backSteps.push(cap.to); // typically -1 (base yard)

        // Brisk, Ludo-King-like rapid zip back (~45ms/step for short, capped around ~1.15s total for long)
        const backStepMs = Math.max(24, Math.min(48, Math.round(1150 / Math.max(1, backSteps.length))));
        const tickStride = backSteps.length > 18 ? 2 : 1;

        backSteps.forEach((stepProgress, idx) => {
          const delay = captureStartDelay + 90 + idx * backStepMs;
          const tid = window.setTimeout(() => {
            setVisualProgress((prev) => ({ ...prev, [cap.id]: stepProgress }));
            if (stepProgress === cap.to) {
              soundFx.captureLand();
            } else if (idx % tickStride === 0) {
              soundFx.captureStep(idx, backSteps.length);
            }
          }, delay);
          timersRef.current.push(tid);
        });

        maxCaptureEnd = Math.max(
          maxCaptureEnd,
          captureStartDelay + 90 + backSteps.length * backStepMs + 140,
        );
      }
    }

    const doneTid = window.setTimeout(() => {
      setHoppingTokenId(null);
      setCapturedTokenIds(new Set());
      onAnimatingChange?.(false);
    }, maxCaptureEnd);
    timersRef.current.push(doneTid);

    return () => {
      clearTimers();
    };
  }, [positionsKey, finishProgress, onAnimatingChange]);

  // Ensure parent animating flag resets if board unmounts mid-hop
  useEffect(() => {
    return () => {
      onAnimatingChange?.(false);
    };
  }, [onAnimatingChange]);

  const sortedTokens = useMemo<TokenRenderEntry[]>(() => {
    const items = game.players.flatMap((player) =>
      player.tokens.map((token, tokenIndex) => {
        const shownProgress = visualProgress[token.id] ?? token.progress;
        const [row, col] = getBoardCoords(player.color, shownProgress, tokenIndex, trackLength);
        const cellKey =
          shownProgress < 0
            ? `yard-${player.color}-${tokenIndex}`
            : shownProgress >= finishProgress
              ? `finish-${player.color}`
              : `cell-${row}-${col}`;
        return {
          player,
          token,
          shownProgress,
          tokenIndex,
          row,
          col,
          cellKey,
          selectable: legal.has(token.id),
        };
      })
    );

    const map = new Map<string, typeof items>();
    for (const item of items) {
      const list = map.get(item.cellKey) ?? [];
      list.push(item);
      map.set(item.cellKey, list);
    }

    return Array.from(map.values())
      .flatMap((group) => {
        const offsets = CLUSTER_OFFSETS[Math.min(4, group.length)] ?? CLUSTER_OFFSETS[4];
        return group.map((entry, idxInGroup) => {
          const isFinished = entry.shownProgress >= finishProgress;
          return {
            ...entry,
            groupSize: group.length,
            offset: (offsets[idxInGroup] ?? [0, 0]) as [number, number],
            finishPixelPos: isFinished
              ? getFinishSlotPixelCoords(entry.player.color, idxInGroup, group.length)
              : undefined,
          };
        });
      })
      .sort((a, b) => Number(a.selectable) - Number(b.selectable));
  }, [game.players, visualProgress, legal, trackLength, finishProgress]);

  return (
    <div className="board-frame">
      <svg
        className="ludo-svg"
        viewBox="0 0 600 600"
        role="img"
        aria-label="Ludo game board"
      >
        <defs>
          <filter id="pawn-shadow" x="-35%" y="-35%" width="170%" height="170%">
            <feDropShadow dx="0" dy="3" stdDeviation="2.5" floodColor="#091026" floodOpacity="0.42" />
          </filter>
          <filter id="yard-card-shadow" x="-10%" y="-10%" width="120%" height="120%">
            <feDropShadow dx="0" dy="2" stdDeviation="3" floodColor="#000000" floodOpacity="0.16" />
          </filter>
          {(Object.keys(COLOR_PALETTE) as PlayerColor[]).map((c) => (
            <linearGradient key={c} id={`grad-${c}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor={COLOR_PALETTE[c].light} />
              <stop offset="45%" stopColor={COLOR_PALETTE[c].main} />
              <stop offset="100%" stopColor={COLOR_PALETTE[c].dark} />
            </linearGradient>
          ))}
        </defs>

        {/* Crisp themed board base */}
        <rect width="600" height="600" rx="18" fill="var(--board-surface, #ffffff)" />

        <g transform={rotation ? `rotate(${rotation} 300 300)` : undefined}>
          <BoardGrid
            activeColor={currentPlayer?.color}
            isGameFinished={game.phase === 'finished'}
          />

          {/* Player Pawns — render non-selectable first, selectable on top so taps always hit legal tokens */}
          <BoardTokens
            tokens={sortedTokens}
            finishProgress={finishProgress}
            disabled={disabled}
            hoppingTokenId={hoppingTokenId}
            hoppingStep={hoppingStep}
            capturedTokenIds={capturedTokenIds}
            rotation={rotation}
            onMove={onMove}
          />
        </g>
      </svg>
    </div>
  );
};
