import React, { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { easeInOutCubic, hermiteStep } from '../../animations/index.js';
import { soundFx } from '../../audio/index.js';
import type { GameState } from '../../types.js';
import { PawnDefs, PawnSvg, type PieceDomNodes } from '../piece/index.js';
import { LaddersOverlay } from './LaddersOverlay.js';
import { SNL_BOARD_SIZE, SNL_SNAKE_BY_HEAD } from './snl.constants.js';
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
  isDiceRolling?: boolean;
  onAnimatingChange?: (animating: boolean) => void;
}

interface SnlPawnNodesProps {
  tokenId: string;
  color: GameState['players'][number]['color'];
  x: number;
  y: number;
  scale: number;
  isMoving: boolean;
  onRegisterNodes: (tokenId: string, nodes: PieceDomNodes | null) => void;
}

const SnlPawnItem: React.FC<SnlPawnNodesProps> = ({
  tokenId,
  color,
  x,
  y,
  scale,
  isMoving,
  onRegisterNodes,
}) => {
  const groupRef = useRef<SVGGElement | null>(null);
  const scaleRef = useRef<SVGGElement | null>(null);
  const bodyRef = useRef<SVGGElement | null>(null);
  const shadowRef = useRef<SVGGElement | null>(null);

  useLayoutEffect(() => {
    if (groupRef.current && scaleRef.current && bodyRef.current && shadowRef.current) {
      onRegisterNodes(tokenId, {
        groupEl: groupRef.current,
        scaleEl: scaleRef.current,
        bodyEl: bodyRef.current,
        shadowEl: shadowRef.current,
      });
    }
    return () => {
      onRegisterNodes(tokenId, null);
    };
  }, [tokenId, onRegisterNodes]);

  return (
    <g
      ref={groupRef}
      className={`pawn-group ${isMoving ? 'pawn-moving' : ''}`}
      style={{ transform: `translate(${x}px, ${y}px)` }}
    >
      <PawnSvg
        color={color}
        scale={scale}
        isMoving={isMoving}
        scaleRef={scaleRef}
        bodyRef={bodyRef}
        shadowRef={shadowRef}
      />
    </g>
  );
};

const getSnlScale = (groupSize: number): number =>
  groupSize >= 3 ? 1.08 : groupSize === 2 ? 1.24 : 1.44;

const computeSnlPoses = (
  players: GameState['players'],
  progressMap: Record<string, number>,
): Map<string, { x: number; y: number; scale: number }> => {
  const bySquare = new Map<number, Array<{ tokenId: string; sq: number }>>();
  for (const player of players) {
    if (player.finishRank === 99) continue;
    const token = player.tokens[0];
    if (!token) continue;
    const sq = progressMap[token.id] ?? token.progress;
    const list = bySquare.get(sq) ?? [];
    list.push({ tokenId: token.id, sq });
    bySquare.set(sq, list);
  }

  const poses = new Map<string, { x: number; y: number; scale: number }>();
  for (const [sq, group] of bySquare.entries()) {
    const base = squareToPixel(sq);
    const scale = getSnlScale(group.length);
    group.forEach((item, idx) => {
      const offset = getSnlClusterOffset(idx, group.length);
      poses.set(item.tokenId, { x: base.x + offset.x, y: base.y + offset.y, scale });
    });
  }
  return poses;
};

export const SnlBoard: React.FC<SnlBoardProps> = ({
  game,
  isDiceRolling = false,
  onAnimatingChange,
}) => {
  const [visualProgress, setVisualProgress] = useState<Record<string, number>>(() => {
    const init: Record<string, number> = {};
    for (const p of game.players) {
      for (const t of p.tokens) init[t.id] = t.progress;
    }
    return init;
  });
  const [movingTokenId, setMovingTokenId] = useState<string | null>(null);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const playersRef = useRef(game.players);
  playersRef.current = game.players;
  const visualRef = useRef<Record<string, number>>(visualProgress);
  visualRef.current = visualProgress;
  const pieceNodesRef = useRef<Map<string, PieceDomNodes>>(new Map());
  const lastSettledPoseRef = useRef<Map<string, { x: number; y: number; scale: number }>>(new Map());
  const lastAnimatedRollIdRef = useRef<number>(game.lastSnlMove?.rollId ?? 0);
  const gameIdRef = useRef<string>(game.id);
  const onAnimatingChangeRef = useRef(onAnimatingChange);
  onAnimatingChangeRef.current = onAnimatingChange;

  useLayoutEffect(() => {
    return () => {
      onAnimatingChangeRef.current?.(false);
    };
  }, []);

  const getTrayDockSvgPoint = useCallback((color: GameState['players'][number]['color']): Point2D | null => {
    const svgEl = svgRef.current;
    if (!svgEl || typeof document === 'undefined') return null;
    const dockEl =
      document.querySelector(`[data-snl-dock="${color}"]`) ??
      document.querySelector(`[data-tray-color="${color}"]`);
    if (!dockEl) return null;
    const svgRect = svgEl.getBoundingClientRect();
    if (svgRect.width <= 0 || svgRect.height <= 0) return null;
    const dockRect = dockEl.getBoundingClientRect();
    const cx = dockRect.left + dockRect.width / 2;
    const cy = dockRect.top + dockRect.height / 2;
    return {
      x: ((cx - svgRect.left) / svgRect.width) * 600,
      y: ((cy - svgRect.top) / svgRect.height) * 600,
    };
  }, []);

  const handleRegisterNodes = useCallback((tokenId: string, nodes: PieceDomNodes | null) => {
    if (nodes) {
      pieceNodesRef.current.set(tokenId, nodes);
    } else {
      pieceNodesRef.current.delete(tokenId);
    }
  }, []);

  const effectiveMovingId = useMemo<string | null>(() => {
    if (movingTokenId) return movingTokenId;
    if (isDiceRolling) return null;
    const move = game.lastSnlMove;
    if (
      gameIdRef.current === game.id &&
      move &&
      move.rollId !== lastAnimatedRollIdRef.current &&
      !(move.from === move.steppedTo && move.steppedTo === move.finalTo)
    ) {
      return move.tokenId;
    }
    return null;
  }, [movingTokenId, isDiceRolling, game.id, game.lastSnlMove]);

  // Reset cleanly when a new game starts
  useLayoutEffect(() => {
    if (gameIdRef.current !== game.id) {
      gameIdRef.current = game.id;
      lastAnimatedRollIdRef.current = game.lastSnlMove?.rollId ?? 0;
      for (const nodes of pieceNodesRef.current.values()) {
        nodes.groupEl.style.transform = '';
        nodes.scaleEl.style.transform = '';
        nodes.bodyEl.style.transform = '';
        nodes.shadowEl.style.transform = '';
        nodes.shadowEl.style.opacity = '';
      }
      const fresh: Record<string, number> = {};
      for (const p of playersRef.current) {
        for (const t of p.tokens) fresh[t.id] = t.progress;
      }
      visualRef.current = fresh;
      setVisualProgress(fresh);
      setMovingTokenId(null);
      onAnimatingChangeRef.current?.(false);
    }
  }, [game.id, game.lastSnlMove?.rollId]);

  // Smooth 60/120fps S&L movement: C1 Hermite hops -> continuous ladder climb / Bezier snake slide
  useLayoutEffect(() => {
    const move = game.lastSnlMove;
    const syncAll = () => {
      const synced: Record<string, number> = {};
      for (const p of playersRef.current) {
        for (const t of p.tokens) synced[t.id] = t.progress;
      }
      visualRef.current = synced;
      setVisualProgress(synced);
    };

    if (!move || move.rollId === lastAnimatedRollIdRef.current) {
      syncAll();
      return;
    }

    // Never start moving the pawn while a dice roll animation is still in flight
    if (isDiceRolling) {
      const holdMap: Record<string, number> = {};
      for (const p of playersRef.current) {
        for (const t of p.tokens) {
          holdMap[t.id] = t.id === move.tokenId ? move.from : t.progress;
        }
      }
      visualRef.current = holdMap;
      setVisualProgress(holdMap);
      return;
    }

    lastAnimatedRollIdRef.current = move.rollId;

    if (move.from === move.steppedTo && move.steppedTo === move.finalTo) {
      syncAll();
      if (move.trigger === 'forfeit') {
        soundFx.forfeit();
      } else if (move.trigger === 'overshoot' || move.trigger === 'locked') {
        soundFx.noMoves();
      }
      return;
    }

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

    if (prefersReducedMotion) {
      syncAll();
      if (move.trigger === 'ladder') soundFx.ladderClimb();
      else if (move.trigger === 'snake') soundFx.snakeBite(0.55);
      else if (move.finalTo < SNL_BOARD_SIZE) soundFx.step(0);
      onAnimatingChangeRef.current?.(false);
      return;
    }

    let cancelled = false;
    let finished = false;
    let rafId: number | null = null;

    const resetMoverNodes = () => {
      const nodes = pieceNodesRef.current.get(move.tokenId);
      if (!nodes) return;
      nodes.groupEl.style.transform = '';
      nodes.scaleEl.style.transform = '';
      nodes.bodyEl.style.transform = '';
      nodes.shadowEl.style.transform = '';
      nodes.shadowEl.style.opacity = '';
    };

    const currentPlayers = playersRef.current;
    const preMoveMap: Record<string, number> = {};
    const finalMap: Record<string, number> = {};
    for (const p of currentPlayers) {
      for (const t of p.tokens) {
        preMoveMap[t.id] = t.id === move.tokenId ? move.from : t.progress;
        finalMap[t.id] = t.progress;
      }
    }

    const prePoses = computeSnlPoses(currentPlayers, preMoveMap);
    const finalPoses = computeSnlPoses(currentPlayers, finalMap);
    const moverPlayer = currentPlayers.find((p) => p.tokens.some((t) => t.id === move.tokenId));
    const isEnteringBoard = move.from <= 0;
    const trayStartPt = isEnteringBoard && moverPlayer ? getTrayDockSvgPoint(moverPlayer.color) : null;
    const startPose = trayStartPt
      ? { x: trayStartPt.x, y: trayStartPt.y, scale: 1.05 }
      : (lastSettledPoseRef.current.get(move.tokenId) ??
        prePoses.get(move.tokenId) ?? {
          ...squareToPixel(move.from),
          scale: 1.44,
        });
    const endPose =
      finalPoses.get(move.tokenId) ?? {
        ...squareToPixel(move.finalTo),
        scale: 1.44,
      };

    visualRef.current = preMoveMap;
    setVisualProgress(preMoveMap);
    setMovingTokenId(move.tokenId);
    onAnimatingChangeRef.current?.(true);

    const nodesOnStart = pieceNodesRef.current.get(move.tokenId);
    if (nodesOnStart) {
      nodesOnStart.groupEl.style.transform = `translate(${startPose.x}px, ${startPose.y}px)`;
      nodesOnStart.scaleEl.style.transform = `scale(${startPose.scale})`;
      nodesOnStart.bodyEl.style.transform = '';
      nodesOnStart.shadowEl.style.transform = '';
      nodesOnStart.shadowEl.style.opacity = '';
    }

    const stepCount = Math.max(0, move.steppedTo - move.from);

    const hopWaypoints: Point2D[] = [{ x: startPose.x, y: startPose.y }];
    for (let i = 1; i <= stepCount; i += 1) {
      const sq = move.from + i;
      if (i === stepCount && move.finalTo === move.steppedTo) {
        hopWaypoints.push({ x: endPose.x, y: endPose.y });
      } else {
        hopWaypoints.push(squareToPixel(sq));
      }
    }

    // Match Ludo's exact visual speed (40px / 212ms ≈ 0.189 px/ms) across S&L's 1.5x wider 60px tiles
    const segDurations: number[] = [];
    for (let i = 0; i < stepCount; i += 1) {
      if (isEnteringBoard && i === 0) {
        const p0 = hopWaypoints[0];
        const p1 = hopWaypoints[1] ?? p0;
        const entryDist = Math.hypot(p1.x - p0.x, p1.y - p0.y);
        segDurations.push(Math.max(380, Math.min(640, Math.round(entryDist * 1.05))));
      } else {
        segDurations.push(stepCount === 1 ? 360 : 320);
      }
    }
    const segStarts: number[] = [];
    let hopDurationMs = 0;
    for (const d of segDurations) {
      segStarts.push(hopDurationMs);
      hopDurationMs += d;
    }

    const hasLadder = move.trigger === 'ladder' && move.finalTo !== move.steppedTo;
    const hasSnake = move.trigger === 'snake' && move.finalTo !== move.steppedTo;
    const glidePauseMs = (hasLadder || hasSnake) && stepCount > 0 ? 110 : 0;

    let glideDurationMs = 0;
    const ladderStart = squareToPixel(move.steppedTo);
    const ladderEnd = { x: endPose.x, y: endPose.y };
    let snakeCurve: ReturnType<typeof getSnakeCurve> | null = null;

    if (hasLadder) {
      const dist = Math.hypot(ladderEnd.x - ladderStart.x, ladderEnd.y - ladderStart.y);
      glideDurationMs = Math.max(680, Math.min(1150, Math.round(dist * 2.45)));
    } else if (hasSnake) {
      const snakeDef = SNL_SNAKE_BY_HEAD[move.steppedTo];
      const rawCurve = getSnakeCurve(move.steppedTo, move.finalTo, snakeDef?.curveSign ?? 1);
      snakeCurve = { ...rawCurve, p3: { x: endPose.x, y: endPose.y } };
      const dist = Math.hypot(snakeCurve.p3.x - snakeCurve.p0.x, snakeCurve.p3.y - snakeCurve.p0.y);
      glideDurationMs = Math.max(820, Math.min(1380, Math.round(dist * 2.8)));
    }

    const glideStartMs = hopDurationMs + glidePauseMs;
    const totalAnimMs = glideStartMs + glideDurationMs;

    if (stepCount > 0) {
      soundFx.step(0);
    }

    let lastPlayedStep = 0;
    let glideSoundStarted = false;
    const startedAt = performance.now();

    const tick = (now: number) => {
      if (cancelled) return;
      const elapsed = Math.max(0, now - startedAt);
      const nodes = pieceNodesRef.current.get(move.tokenId);

      if (stepCount > 0 && elapsed <= hopDurationMs) {
        const hopT = Math.min(1, elapsed / hopDurationMs);
        let k = stepCount - 1;
        for (let i = 0; i < stepCount; i += 1) {
          if (elapsed < segStarts[i] + segDurations[i]) {
            k = i;
            break;
          }
        }
        const segDur = Math.max(1, segDurations[k] ?? 272);
        const u = hopT >= 1 ? 1 : Math.min(1, Math.max(0, (elapsed - (segStarts[k] ?? 0)) / segDur));

        if (k > lastPlayedStep) {
          lastPlayedStep = k;
          soundFx.step(k);
        }

        if (nodes) {
          const cruiseV = 0.44;
          const v0 = k === 0 ? 0 : cruiseV;
          const v1 = k === stepCount - 1 ? 0 : cruiseV;
          const easedU = hopT >= 1 ? 1 : hermiteStep(u, v0, v1);
          const p0 = hopWaypoints[k];
          const p1 = hopWaypoints[k + 1] ?? p0;
          const px = p0.x + (p1.x - p0.x) * easedU;
          const py = p0.y + (p1.y - p0.y) * easedU;

          const targetHopScale = hasLadder || hasSnake ? 1.44 : endPose.scale;
          const curScale =
            startPose.scale + (targetHopScale - startPose.scale) * easeInOutCubic(hopT);

          if (hopT < 1) {
            const lift = Math.sin(Math.PI * u);
            const arcHeight = isEnteringBoard && k === 0 ? 7.2 : 4.5;
            const hopY = -lift * arcHeight;
            nodes.groupEl.style.transform = `translate(${px.toFixed(2)}px, ${py.toFixed(2)}px)`;
            nodes.scaleEl.style.transform = `scale(${curScale.toFixed(4)})`;
            nodes.bodyEl.style.transform = `translate(0px, ${hopY.toFixed(2)}px) scale(${(1 - lift * 0.015).toFixed(4)}, ${(1 + lift * 0.022).toFixed(4)})`;
            nodes.shadowEl.style.transform = `scale(${(1 - lift * 0.16).toFixed(4)})`;
            nodes.shadowEl.style.opacity = (0.92 - lift * 0.24).toFixed(3);
          } else {
            const restPt = hopWaypoints[hopWaypoints.length - 1];
            nodes.groupEl.style.transform = `translate(${restPt.x.toFixed(2)}px, ${restPt.y.toFixed(2)}px)`;
            nodes.scaleEl.style.transform = `scale(${targetHopScale.toFixed(4)})`;
            nodes.bodyEl.style.transform = '';
            nodes.shadowEl.style.transform = '';
            nodes.shadowEl.style.opacity = '';
          }
        }
      } else if (stepCount > 0 && (hasLadder || hasSnake) && elapsed < glideStartMs) {
        if (nodes) {
          const restPt = hopWaypoints[hopWaypoints.length - 1];
          nodes.groupEl.style.transform = `translate(${restPt.x.toFixed(2)}px, ${restPt.y.toFixed(2)}px)`;
          nodes.scaleEl.style.transform = 'scale(1.4400)';
          nodes.bodyEl.style.transform = '';
          nodes.shadowEl.style.transform = '';
          nodes.shadowEl.style.opacity = '';
        }
      } else if ((hasLadder || hasSnake) && elapsed >= glideStartMs) {
        if (!glideSoundStarted) {
          glideSoundStarted = true;
          if (hasLadder) soundFx.ladderClimb();
          else if (hasSnake) soundFx.snakeBite(glideDurationMs / 1000);
        }

        const glideT = Math.min(1, (elapsed - glideStartMs) / glideDurationMs);
        const eased = easeInOutCubic(glideT);
        const pt = hasLadder
          ? {
              x: ladderStart.x + (ladderEnd.x - ladderStart.x) * eased,
              y: ladderStart.y + (ladderEnd.y - ladderStart.y) * eased,
            }
          : snakeCurve
            ? evalCubicBezier(snakeCurve.p0, snakeCurve.c1, snakeCurve.c2, snakeCurve.p3, eased)
            : ladderEnd;

        const curScale = 1.44 + (endPose.scale - 1.44) * eased;
        if (nodes) {
          const lift = Math.sin(Math.PI * glideT);
          const hopY = hasLadder ? -lift * 4.5 : -lift * 2.5;
          nodes.groupEl.style.transform = `translate(${pt.x.toFixed(2)}px, ${pt.y.toFixed(2)}px)`;
          nodes.scaleEl.style.transform = `scale(${curScale.toFixed(4)})`;
          nodes.bodyEl.style.transform = glideT < 1 ? `translate(0px, ${hopY.toFixed(2)}px)` : '';
          nodes.shadowEl.style.transform =
            glideT < 1 ? `scale(${(1 - lift * 0.14).toFixed(4)})` : '';
          nodes.shadowEl.style.opacity = glideT < 1 ? (0.9 - lift * 0.2).toFixed(3) : '';
        }
      }

      if (elapsed < totalAnimMs) {
        rafId = requestAnimationFrame(tick);
      } else {
        rafId = null;
        finished = true;
        resetMoverNodes();
        if (nodes) {
          nodes.groupEl.style.transform = `translate(${endPose.x}px, ${endPose.y}px)`;
          nodes.scaleEl.style.transform = `scale(${endPose.scale})`;
        }
        syncAll();
        setMovingTokenId(null);
        onAnimatingChangeRef.current?.(false);
      }
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelled = true;
      if (rafId !== null) cancelAnimationFrame(rafId);
      if (!finished) {
        resetMoverNodes();
      }
      setMovingTokenId(null);
      onAnimatingChangeRef.current?.(false);
    };
  }, [game.lastSnlMove, isDiceRolling, getTrayDockSvgPoint]);

  const renderedPawns = useMemo(() => {
    const bySquare = new Map<
      number,
      Array<{ player: GameState['players'][number]; tokenId: string; sq: number }>
    >();
    for (const player of game.players) {
      if (player.finishRank === 99) continue;
      const token = player.tokens[0];
      if (!token) continue;
      const sq = visualProgress[token.id] ?? token.progress;
      // Unstarted pieces (sq <= 0) sit inside their player tray rectangle until they launch onto Square 1
      if (sq <= 0 && effectiveMovingId !== token.id) continue;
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
      isMoving: boolean;
    }> = [];

    for (const [sq, group] of bySquare.entries()) {
      const base = squareToPixel(sq);
      const scale = getSnlScale(group.length);
      group.forEach((item, idx) => {
        const isMoving = effectiveMovingId === item.tokenId;
        const offset = getSnlClusterOffset(idx, group.length);
        const x = base.x + offset.x;
        const y = base.y + offset.y;
        if (!isMoving) {
          lastSettledPoseRef.current.set(item.tokenId, { x, y, scale });
        }
        entries.push({
          player: item.player,
          tokenId: item.tokenId,
          x,
          y,
          scale,
          isMoving,
        });
      });
    }

    return entries.sort((a, b) => {
      if (a.isMoving !== b.isMoving) return a.isMoving ? 1 : -1;
      if (a.y !== b.y) return a.y - b.y;
      return a.tokenId.localeCompare(b.tokenId);
    });
  }, [game.players, visualProgress, effectiveMovingId]);

  return (
    <div className="board-frame snl-board-wrap">
      <svg
        ref={svgRef}
        className="ludo-svg snl-svg"
        viewBox="0 0 600 600"
        role="img"
        aria-label="Snakes and Ladders 10 by 10 game board"
      >
        <defs>
          <PawnDefs />
          <clipPath id="snl-board-clip">
            <rect width="600" height="600" rx="14" ry="14" />
          </clipPath>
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

        <rect width="600" height="600" rx="14" ry="14" fill="var(--board-surface, #ffffff)" />

        <g clipPath="url(#snl-board-clip)">
          <SnlGrid />
          <LaddersOverlay />
          <SnakesOverlay />
        </g>

        <rect
          x="0.6"
          y="0.6"
          width="598.8"
          height="598.8"
          rx="13.5"
          ry="13.5"
          fill="none"
          stroke="var(--snl-grid-stroke, rgba(17, 17, 20, 0.16))"
          strokeWidth="1.2"
          pointerEvents="none"
        />

        <g className="snl-pawns">
          {renderedPawns.map((entry) => (
            <SnlPawnItem
              key={entry.tokenId}
              tokenId={entry.tokenId}
              color={entry.player.color}
              x={entry.x}
              y={entry.y}
              scale={entry.scale}
              isMoving={entry.isMoving}
              onRegisterNodes={handleRegisterNodes}
            />
          ))}
        </g>
      </svg>
    </div>
  );
};
