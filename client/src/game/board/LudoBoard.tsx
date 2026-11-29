import React, { useEffect, useMemo, useRef, useState } from 'react';
import { soundFx } from '../../audio/index.js';
import { OFFLINE_TRACK_LENGTH } from '../../engine/offlineLudo.js';
import type { GameState, PlayerColor } from '../../types.js';
import { PawnDefs, PieceLayer, type TokenRenderEntry } from '../piece/index.js';
import { BoardGrid } from './BoardGrid.js';
import {
  BOARD_PERSPECTIVE,
  getClusterOffset,
  getFinishSlotPixelCoords,
} from './board.constants.js';
import { getBoardCoords, legalMovesForOnline } from './board.coordinates.js';

export { BOARD_PERSPECTIVE, legalMovesForOnline };

const easeInOutQuad = (t: number): number =>
  t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

const samplePolyline = (
  points: Array<[number, number]>,
  cumLen: number[],
  distance: number,
): [number, number] => {
  const lastIdx = points.length - 1;
  if (lastIdx <= 0) return points[0] ?? [0, 0];
  if (distance <= 0) return points[0];
  const total = cumLen[lastIdx];
  if (distance >= total) return points[lastIdx];

  let lo = 0;
  let hi = lastIdx;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (cumLen[mid] <= distance) lo = mid;
    else hi = mid;
  }
  const segStart = cumLen[lo];
  const segLen = Math.max(0.0001, cumLen[lo + 1] - segStart);
  const localT = (distance - segStart) / segLen;
  const p0 = points[lo];
  const p1 = points[lo + 1];
  return [p0[0] + (p1[0] - p0[0]) * localT, p0[1] + (p1[1] - p0[1]) * localT];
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
  const [captureGlidePos, setCaptureGlidePos] = useState<Record<string, [number, number]>>({});
  const visualRef = useRef<Record<string, number>>(visualProgress);
  const gameRef = useRef<GameState>(game);
  const gameIdRef = useRef<string>(game.id);
  const timersRef = useRef<number[]>([]);
  const rafIdsRef = useRef<number[]>([]);

  gameRef.current = game;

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
    let cancelled = false;
    const clearTimers = () => {
      cancelled = true;
      timersRef.current.forEach((id) => window.clearTimeout(id));
      timersRef.current = [];
      rafIdsRef.current.forEach((id) => cancelAnimationFrame(id));
      rafIdsRef.current = [];
    };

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
      setCaptureGlidePos({});
      onAnimatingChange?.(false);
      return;
    }

    const advances: Array<{ id: string; from: number; to: number }> = [];
    const captures: Array<{
      id: string;
      color: PlayerColor;
      tokenIndex: number;
      from: number;
      to: number;
    }> = [];
    const forfeitedSnaps: Record<string, number> = {};
    let hasForfeitedSnaps = false;

    for (const p of currentGame.players) {
      const isForfeited = p.finishRank === 99;
      p.tokens.forEach((t, tokenIndex) => {
        const cur = visualRef.current[t.id];
        if (cur === undefined) {
          visualRef.current[t.id] = t.progress;
          return;
        }
        if (isForfeited && t.progress !== cur) {
          forfeitedSnaps[t.id] = t.progress;
          visualRef.current[t.id] = t.progress;
          hasForfeitedSnaps = true;
          return;
        }
        if (t.progress > cur) {
          advances.push({ id: t.id, from: cur, to: t.progress });
        } else if (t.progress < cur) {
          captures.push({
            id: t.id,
            color: p.color,
            tokenIndex,
            from: cur,
            to: t.progress,
          });
        }
      });
    }

    if (hasForfeitedSnaps) {
      setVisualProgress((prev) => ({ ...prev, ...forfeitedSnaps }));
    }

    if (advances.length === 0 && captures.length === 0) {
      setHoppingTokenId(null);
      onAnimatingChange?.(false);
      return;
    }

    clearTimers();
    cancelled = false;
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

      const STEP_MS = 340;
      steps.forEach((stepProgress, idx) => {
        const delay = idx * STEP_MS;
        const tid = window.setTimeout(() => {
          if (cancelled) return;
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

    let maxCaptureEnd = totalDuration + 160;

    if (captures.length > 0) {
      const captureStartDelay = totalDuration + 110;

      // Precompute smooth continuous pixel paths for all captured pieces
      const capturePlans = captures.map((cap) => {
        const waypoints: Array<[number, number]> = [];
        for (let s = cap.from; s >= 0; s -= 1) {
          const [r, c] = getBoardCoords(cap.color, s, cap.tokenIndex, trackLength);
          waypoints.push([c * 40 + 20, r * 40 + 20]);
        }
        const [endR, endC] = getBoardCoords(cap.color, cap.to, cap.tokenIndex, trackLength);
        waypoints.push(cap.to < 0 ? [endC * 40, endR * 40] : [endC * 40 + 20, endR * 40 + 20]);

        const cumLen: number[] = [0];
        let totalLen = 0;
        for (let i = 1; i < waypoints.length; i += 1) {
          totalLen += Math.hypot(
            waypoints[i][0] - waypoints[i - 1][0],
            waypoints[i][1] - waypoints[i - 1][1],
          );
          cumLen.push(totalLen);
        }
        const durationMs = Math.max(680, Math.min(1450, Math.round(totalLen * 0.95)));
        return { cap, waypoints, cumLen, totalLen, durationMs };
      });

      const longestSlideMs = Math.max(...capturePlans.map((p) => p.durationMs));

      const startTid = window.setTimeout(() => {
        if (cancelled) return;
        setHoppingTokenId(null);
        soundFx.capture(longestSlideMs / 1000);
        setCapturedTokenIds(new Set(captures.map((c) => c.id)));

        for (const plan of capturePlans) {
          const startedAt = performance.now();
          const tick = (now: number) => {
            if (cancelled) return;
            const t = Math.min(1, (now - startedAt) / plan.durationMs);
            const eased = easeInOutQuad(t);
            const pos = samplePolyline(plan.waypoints, plan.cumLen, eased * plan.totalLen);
            if (t < 1) {
              setCaptureGlidePos((prev) => ({ ...prev, [plan.cap.id]: pos }));
              const rid = requestAnimationFrame(tick);
              rafIdsRef.current.push(rid);
            } else {
              setVisualProgress((prev) => ({ ...prev, [plan.cap.id]: plan.cap.to }));
              setCaptureGlidePos((prev) => {
                const next = { ...prev };
                delete next[plan.cap.id];
                return next;
              });
              soundFx.captureLand();
            }
          };
          const rid = requestAnimationFrame(tick);
          rafIdsRef.current.push(rid);
        }
      }, captureStartDelay);
      timersRef.current.push(startTid);

      maxCaptureEnd = Math.max(maxCaptureEnd, captureStartDelay + longestSlideMs + 180);
    }

    const doneTid = window.setTimeout(() => {
      if (cancelled) return;
      setHoppingTokenId(null);
      setCapturedTokenIds(new Set());
      setCaptureGlidePos({});
      onAnimatingChange?.(false);
    }, maxCaptureEnd);
    timersRef.current.push(doneTid);

    return () => {
      clearTimers();
    };
  }, [positionsKey, finishProgress, trackLength, onAnimatingChange]);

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
      }),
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
          const offset =
            isYard || isFinished
              ? ([0, 0] as [number, number])
              : getClusterOffset(idxInGroup, group.length, rotation);
          const finishPixelPos = isFinished
            ? getFinishSlotPixelCoords(entry.player.color, idxInGroup, group.length)
            : undefined;
          const slidePixelPos = captureGlidePos[entry.token.id];
          const baseX = slidePixelPos
            ? slidePixelPos[0]
            : finishPixelPos
              ? finishPixelPos[0]
              : isYard
                ? entry.col * 40
                : entry.col * 40 + 20;
          const baseY = slidePixelPos
            ? slidePixelPos[1]
            : finishPixelPos
              ? finishPixelPos[1]
              : isYard
                ? entry.row * 40
                : entry.row * 40 + 20;
          return {
            ...entry,
            groupSize: slidePixelPos ? 1 : group.length,
            offset: slidePixelPos ? ([0, 0] as [number, number]) : offset,
            finishPixelPos,
            slidePixelPos,
            _screenY: getScreenY(baseX + (slidePixelPos ? 0 : offset[0]), baseY + (slidePixelPos ? 0 : offset[1])),
          };
        }),
      )
      .sort((a, b) => {
        const aGlide = a.slidePixelPos ? 1 : 0;
        const bGlide = b.slidePixelPos ? 1 : 0;
        if (aGlide !== bGlide) return aGlide - bGlide;
        const aHop = a.token.id === hoppingTokenId ? 1 : 0;
        const bHop = b.token.id === hoppingTokenId ? 1 : 0;
        if (aHop !== bHop) return aHop - bHop;
        if (a.selectable !== b.selectable) return Number(a.selectable) - Number(b.selectable);
        return a._screenY - b._screenY;
      });
  }, [game.players, visualProgress, captureGlidePos, legal, trackLength, finishProgress, rotation, hoppingTokenId]);

  return (
    <div className="board-frame">
      <svg
        className="ludo-svg"
        viewBox="0 0 600 600"
        role="img"
        aria-label="Ludo game board"
      >
        <defs>
          <PawnDefs />
          <filter id="yard-card-shadow" x="-10%" y="-10%" width="120%" height="120%">
            <feDropShadow dx="0" dy="2" stdDeviation="3" floodColor="#000000" floodOpacity="0.16" />
          </filter>
        </defs>

        <rect width="600" height="600" rx="18" fill="var(--board-surface, #ffffff)" />

        <g transform={rotation ? `rotate(${rotation} 300 300)` : undefined}>
          <BoardGrid
            activeColor={currentPlayer?.color}
            isGameFinished={game.phase === 'finished'}
          />

          <PieceLayer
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
