import React, { useEffect, useMemo, useRef, useState } from 'react';
import { OFFLINE_TRACK_LENGTH } from '../../engine/offlineLudo.js';
import type { GameState, PlayerColor } from '../../types.js';
import { soundFx } from '../../utils/sound.js';
import { BoardGrid } from './BoardGrid.js';
import { BoardTokens, type TokenRenderEntry } from './BoardTokens.js';
import {
  BOARD_PERSPECTIVE,
  COLOR_PALETTE,
  HOME_PATHS,
  SAFE_CELLS,
  START_OFFSET,
  TRACK_PATH,
  getClusterOffset,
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

      const STEP_MS = 255;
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

    const getScreenY = (bx: number, by: number): number => {
      switch (((rotation % 360) + 360) % 360) {
        case 90:
          return bx;
        case 180:
          return 600 - by;
        case 270:
          return 600 - bx;
        default:
          return by;
      }
    };

    return Array.from(map.values())
      .flatMap((group) =>
        group.map((entry, idxInGroup) => {
          const isFinished = entry.shownProgress >= finishProgress;
          const isYard = entry.shownProgress < 0;
          const offset = isYard || isFinished
            ? ([0, 0] as [number, number])
            : getClusterOffset(idxInGroup, group.length, rotation);
          const finishPixelPos = isFinished
            ? getFinishSlotPixelCoords(entry.player.color, idxInGroup, group.length)
            : undefined;
          const baseX = finishPixelPos ? finishPixelPos[0] : isYard ? entry.col * 40 : entry.col * 40 + 20;
          const baseY = finishPixelPos ? finishPixelPos[1] : isYard ? entry.row * 40 : entry.row * 40 + 20;
          return {
            ...entry,
            groupSize: group.length,
            offset,
            finishPixelPos,
            _screenY: getScreenY(baseX + offset[0], baseY + offset[1]),
          };
        })
      )
      .sort((a, b) => {
        // Hopping token always renders on top so it arcs cleanly over other pawns
        const aHop = a.token.id === hoppingTokenId ? 1 : 0;
        const bHop = b.token.id === hoppingTokenId ? 1 : 0;
        if (aHop !== bHop) return aHop - bHop;
        // Selectable tokens render above non-selectable so taps always hit legal moves
        if (a.selectable !== b.selectable) return Number(a.selectable) - Number(b.selectable);
        // Depth-sort by screen-space Y so closer 3D pawns overlap further ones naturally
        return a._screenY - b._screenY;
      });
  }, [game.players, visualProgress, legal, trackLength, finishProgress, rotation, hoppingTokenId]);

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
            <feDropShadow dx="0" dy="1.4" stdDeviation="1.35" floodColor="#111114" floodOpacity="0.3" />
          </filter>
          <filter id="yard-card-shadow" x="-10%" y="-10%" width="120%" height="120%">
            <feDropShadow dx="0" dy="2" stdDeviation="3" floodColor="#000000" floodOpacity="0.16" />
          </filter>
          <radialGradient id="pawn-shadow-grad" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#111114" stopOpacity="0.42" />
            <stop offset="62%" stopColor="#111114" stopOpacity="0.2" />
            <stop offset="100%" stopColor="#111114" stopOpacity="0" />
          </radialGradient>
          {(Object.keys(COLOR_PALETTE) as PlayerColor[]).map((c) => {
            const pal = COLOR_PALETTE[c];
            return (
              <React.Fragment key={c}>
                <linearGradient id={`grad-${c}`} x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor={pal.light} />
                  <stop offset="45%" stopColor={pal.main} />
                  <stop offset="100%" stopColor={pal.dark} />
                </linearGradient>
                {/* 3D spherical head gradient with upper-left specular focal point */}
                <radialGradient id={`pawn-head-${c}`} cx="38%" cy="32%" r="68%" fx="30%" fy="24%">
                  <stop offset="0%" stopColor={pal.highlight} />
                  <stop offset="28%" stopColor={pal.light} />
                  <stop offset="68%" stopColor={pal.main} />
                  <stop offset="100%" stopColor={pal.dark} />
                </radialGradient>
                {/* 3D cylindrical conical body gradient */}
                <linearGradient id={`pawn-body-${c}`} x1="0%" y1="0%" x2="100%" y2="12%">
                  <stop offset="0%" stopColor={pal.dark} />
                  <stop offset="26%" stopColor={pal.light} />
                  <stop offset="56%" stopColor={pal.main} />
                  <stop offset="86%" stopColor={pal.dark} />
                  <stop offset="100%" stopColor={pal.deep} />
                </linearGradient>
                {/* Grounded pedestal skirt gradient */}
                <linearGradient id={`pawn-base-${c}`} x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor={pal.deep} />
                  <stop offset="32%" stopColor={pal.main} />
                  <stop offset="72%" stopColor={pal.dark} />
                  <stop offset="100%" stopColor={pal.deep} />
                </linearGradient>
              </React.Fragment>
            );
          })}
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
