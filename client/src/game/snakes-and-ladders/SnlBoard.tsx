import React, { useEffect, useMemo, useRef, useState } from 'react';
import { soundFx } from '../../audio/index.js';
import type { GameState } from '../../types.js';
import { PawnDefs, PawnSvg } from '../piece/index.js';
import { LaddersOverlay } from './LaddersOverlay.js';
import { SNL_SNAKE_BY_HEAD } from './snl.constants.js';
import {
  evalCubicBezier,
  getSnakeCurve,
  getSnlClusterOffset,
  squareToPixel,
  type Point2D,
} from './snl.coordinates.js';
import { SnlGrid } from './SnlGrid.js';
import { SnakesOverlay } from './SnakesOverlay.js';

export interface SnlBoardProps {
  game: GameState;
  onAnimatingChange?: (animating: boolean) => void;
}

const easeInOutCubic = (t: number): number =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

export const SnlBoard: React.FC<SnlBoardProps> = ({ game, onAnimatingChange }) => {
  // Visual progress per tokenId during step-by-step hops
  const [visualProgress, setVisualProgress] = useState<Record<string, number>>(() => {
    const init: Record<string, number> = {};
    for (const p of game.players) {
      for (const t of p.tokens) init[t.id] = t.progress;
    }
    return init;
  });

  // Override pixel position during smooth ladder climb or curved snake slide
  const [glidePos, setGlidePos] = useState<{ tokenId: string; point: Point2D } | null>(null);
  const [hoppingTokenId, setHoppingTokenId] = useState<string | null>(null);
  const [hoppingStep, setHoppingStep] = useState(0);

  const lastAnimatedRollIdRef = useRef<number>(game.lastSnlMove?.rollId ?? 0);
  const gameIdRef = useRef<string>(game.id);
  const onAnimatingChangeRef = useRef(onAnimatingChange);
  onAnimatingChangeRef.current = onAnimatingChange;

  // Reset cleanly when a new game starts
  useEffect(() => {
    if (gameIdRef.current !== game.id) {
      gameIdRef.current = game.id;
      lastAnimatedRollIdRef.current = game.lastSnlMove?.rollId ?? 0;
      const fresh: Record<string, number> = {};
      for (const p of game.players) {
        for (const t of p.tokens) fresh[t.id] = t.progress;
      }
      setVisualProgress(fresh);
      setGlidePos(null);
      setHoppingTokenId(null);
      onAnimatingChangeRef.current?.(false);
    }
  }, [game.id, game.players, game.lastSnlMove?.rollId]);

  // Animate new S&L moves: step-by-step hops -> ladder climb / curved snake slide
  useEffect(() => {
    const move = game.lastSnlMove;
    if (!move || move.rollId === lastAnimatedRollIdRef.current) {
      // Keep non-animating tokens synced with latest game state
      const synced: Record<string, number> = {};
      for (const p of game.players) {
        for (const t of p.tokens) synced[t.id] = t.progress;
      }
      setVisualProgress(synced);
      return;
    }

    lastAnimatedRollIdRef.current = move.rollId;
    let cancelled = false;
    const timers: number[] = [];
    let rafId: number | null = null;

    const syncAll = () => {
      const synced: Record<string, number> = {};
      for (const p of game.players) {
        for (const t of p.tokens) synced[t.id] = t.progress;
      }
      setVisualProgress(synced);
    };

    // No movement (overshoot, locked, or 3-sixes forfeit)
    if (move.from === move.steppedTo && move.steppedTo === move.finalTo) {
      syncAll();
      if (move.trigger === 'forfeit') {
        soundFx.forfeit();
      } else if (move.trigger === 'overshoot' || move.trigger === 'locked') {
        soundFx.noMoves();
      }
      return;
    }

    onAnimatingChangeRef.current?.(true);

    // Set initial position for the moving token to `from`
    setVisualProgress((prev) => {
      const next: Record<string, number> = { ...prev };
      for (const p of game.players) {
        for (const t of p.tokens) {
          next[t.id] = t.id === move.tokenId ? move.from : t.progress;
        }
      }
      return next;
    });

    const stepCount = Math.max(0, move.steppedTo - move.from);
    const STEP_MS = 340;

    const runPostHop = () => {
      if (cancelled) return;
      setHoppingTokenId(null);

      if (move.trigger === 'ladder' && move.finalTo !== move.steppedTo) {
        soundFx.ladderClimb();
        const startPt = squareToPixel(move.steppedTo);
        const endPt = squareToPixel(move.finalTo);
        const dist = Math.hypot(endPt.x - startPt.x, endPt.y - startPt.y);
        const duration = Math.max(580, Math.min(950, Math.round(dist * 2.1)));
        const startedAt = performance.now();

        const tick = (now: number) => {
          if (cancelled) return;
          const t = Math.min(1, (now - startedAt) / duration);
          const eased = easeInOutCubic(t);
          setGlidePos({
            tokenId: move.tokenId,
            point: {
              x: startPt.x + (endPt.x - startPt.x) * eased,
              y: startPt.y + (endPt.y - startPt.y) * eased,
            },
          });
          if (t < 1) {
            rafId = requestAnimationFrame(tick);
          } else {
            syncAll();
            setGlidePos(null);
            onAnimatingChangeRef.current?.(false);
          }
        };
        rafId = requestAnimationFrame(tick);
        return;
      }

      if (move.trigger === 'snake' && move.finalTo !== move.steppedTo) {
        const snakeDef = SNL_SNAKE_BY_HEAD[move.steppedTo];
        const { p0, c1, c2, p3 } = getSnakeCurve(
          move.steppedTo,
          move.finalTo,
          snakeDef?.curveSign ?? 1,
        );
        const dist = Math.hypot(p3.x - p0.x, p3.y - p0.y);
        const duration = Math.max(720, Math.min(1150, Math.round(dist * 2.4)));
        soundFx.snakeBite(duration / 1000);
        const startedAt = performance.now();

        const tick = (now: number) => {
          if (cancelled) return;
          const t = Math.min(1, (now - startedAt) / duration);
          const eased = easeInOutCubic(t);
          setGlidePos({
            tokenId: move.tokenId,
            point: evalCubicBezier(p0, c1, c2, p3, eased),
          });
          if (t < 1) {
            rafId = requestAnimationFrame(tick);
          } else {
            syncAll();
            setGlidePos(null);
            onAnimatingChangeRef.current?.(false);
          }
        };
        rafId = requestAnimationFrame(tick);
        return;
      }

      syncAll();
      if (move.finalTo >= 100) {
        soundFx.win();
      }
      onAnimatingChangeRef.current?.(false);
    };

    if (stepCount === 0) {
      runPostHop();
    } else {
      for (let i = 1; i <= stepCount; i += 1) {
        const sq = move.from + i;
        const timerId = window.setTimeout(() => {
          if (cancelled) return;
          setHoppingTokenId(move.tokenId);
          setHoppingStep(i);
          setVisualProgress((prev) => ({ ...prev, [move.tokenId]: sq }));
          soundFx.step(i - 1);
        }, (i - 1) * STEP_MS);
        timers.push(timerId);
      }

      const doneTimer = window.setTimeout(runPostHop, stepCount * STEP_MS + 140);
      timers.push(doneTimer);
    }

    return () => {
      cancelled = true;
      timers.forEach((id) => window.clearTimeout(id));
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [game.lastSnlMove, game.players]);

  // Group pawns by square so multiple pawns on the same square offset cleanly
  const renderedPawns = useMemo(() => {
    const bySquare = new Map<number, Array<{ player: GameState['players'][number]; tokenId: string; sq: number }>>();
    for (const player of game.players) {
      const token = player.tokens[0];
      if (!token) continue;
      const sq = visualProgress[token.id] ?? token.progress;
      const list = bySquare.get(sq) ?? [];
      list.push({ player, tokenId: token.id, sq });
      bySquare.set(sq, list);
    }

    const entries: Array<{
      player: GameState['players'][number];
      tokenId: string;
      x: number;
      y: number;
      scale: number;
      isGliding: boolean;
    }> = [];

    for (const [sq, group] of bySquare.entries()) {
      const base = squareToPixel(sq);
      group.forEach((item, idx) => {
        const isGliding = glidePos?.tokenId === item.tokenId;
        const offset = isGliding ? { x: 0, y: 0 } : getSnlClusterOffset(idx, group.length);
        const point = isGliding ? glidePos.point : { x: base.x + offset.x, y: base.y + offset.y };
        const scale = group.length >= 3 ? 1.08 : group.length === 2 ? 1.24 : 1.44;
        entries.push({
          player: item.player,
          tokenId: item.tokenId,
          x: point.x,
          y: point.y,
          scale,
          isGliding,
        });
      });
    }

    // Painter's order: sort by y ascending, gliding pawn always on top
    return entries.sort((a, b) => {
      if (a.isGliding !== b.isGliding) return a.isGliding ? 1 : -1;
      return a.y - b.y;
    });
  }, [game.players, visualProgress, glidePos]);

  return (
    <div className="board-frame snl-board-wrap">
      <svg
        className="ludo-svg snl-svg"
        viewBox="0 0 600 600"
        role="img"
        aria-label="Snakes and Ladders 10 by 10 game board"
      >
        <defs>
          <PawnDefs />
          <filter id="snl-overlay-shadow" x="-15%" y="-15%" width="130%" height="130%">
            <feDropShadow dx="0" dy="2" stdDeviation="2.2" floodColor="#111114" floodOpacity="0.24" />
          </filter>
          <linearGradient id="snl-finish-grad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#fef08a" />
            <stop offset="100%" stopColor="#fde047" />
          </linearGradient>
          <linearGradient id="snl-start-grad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#dcfce7" />
            <stop offset="100%" stopColor="#bbf7d0" />
          </linearGradient>
        </defs>

        <rect width="600" height="600" rx="18" fill="var(--board-surface, #ffffff)" />

        <SnlGrid />
        <LaddersOverlay />
        <SnakesOverlay />

        {/* Pawns layer (Shared 3D Neo-Brutalist PawnSvg) */}
        <g className="snl-pawns">
          {renderedPawns.map((entry) => (
            <g
              key={entry.tokenId}
              className={`pawn-group ${hoppingTokenId === entry.tokenId ? 'pawn-hopping' : ''} ${entry.isGliding ? 'pawn-gliding' : ''}`}
              transform={`translate(${entry.x}, ${entry.y})`}
            >
              <PawnSvg
                color={entry.player.color}
                scale={entry.scale}
                isHopping={hoppingTokenId === entry.tokenId}
                hoppingStep={hoppingStep}
              />
            </g>
          ))}
        </g>
      </svg>
    </div>
  );
};
