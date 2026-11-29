import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { easeInOutCubic, hermiteStep } from '../../animations/index.js';
import { soundFx } from '../../audio/index.js';
import { OFFLINE_TRACK_LENGTH } from '../../engine/offlineLudo.js';
import type { GameState, PlayerColor } from '../../types.js';
import {
  PawnDefs,
  PieceLayer,
  getPieceScale,
  type PieceDomNodes,
  type TokenRenderEntry,
} from '../piece/index.js';
import { BoardGrid } from './BoardGrid.js';
import {
  BOARD_PERSPECTIVE,
  getClusterOffset,
  getFinishSlotPixelCoords,
} from './board.constants.js';
import { getBoardCoords, legalMovesForOnline } from './board.coordinates.js';

export { BOARD_PERSPECTIVE, legalMovesForOnline };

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

interface TokenPose {
  x: number;
  y: number;
  scale: number;
}

const computePosesForProgressMap = (
  game: GameState,
  progressMap: Record<string, number>,
  trackLength: number,
  finishProgress: number,
  rotation: number,
): Map<string, TokenPose> => {
  const rawItems = game.players.flatMap((player) =>
    player.tokens.map((token, tokenIndex) => {
      const prog = progressMap[token.id] ?? token.progress;
      const [row, col] = getBoardCoords(player.color, prog, tokenIndex, trackLength);
      const cellKey =
        prog < 0
          ? `yard-${player.color}-${tokenIndex}`
          : prog >= finishProgress
            ? `finish-${player.color}`
            : `cell-${row}-${col}`;
      return { player, token, prog, tokenIndex, row, col, cellKey };
    }),
  );

  const byCell = new Map<string, typeof rawItems>();
  for (const item of rawItems) {
    const list = byCell.get(item.cellKey) ?? [];
    list.push(item);
    byCell.set(item.cellKey, list);
  }

  const poses = new Map<string, TokenPose>();
  for (const group of byCell.values()) {
    group.forEach((entry, idxInGroup) => {
      const isYard = entry.prog < 0;
      const isFinished = entry.prog >= finishProgress;
      const offset =
        isYard || isFinished
          ? ([0, 0] as [number, number])
          : getClusterOffset(idxInGroup, group.length, rotation);
      const finishPixelPos = isFinished
        ? getFinishSlotPixelCoords(entry.player.color, idxInGroup, group.length)
        : undefined;
      const baseX = finishPixelPos ? finishPixelPos[0] : isYard ? entry.col * 40 : entry.col * 40 + 20;
      const baseY = finishPixelPos ? finishPixelPos[1] : isYard ? entry.row * 40 : entry.row * 40 + 20;
      poses.set(entry.token.id, {
        x: baseX + offset[0],
        y: baseY + offset[1],
        scale: getPieceScale(isYard, isFinished, group.length, false),
      });
    });
  }
  return poses;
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
  const [movingTokenIds, setMovingTokenIds] = useState<Set<string>>(() => new Set());

  const visualRef = useRef<Record<string, number>>(visualProgress);
  const gameRef = useRef<GameState>(game);
  const gameIdRef = useRef<string>(game.id);
  const rotationRef = useRef<number>(rotation);
  const pieceNodesRef = useRef<Map<string, PieceDomNodes>>(new Map());
  const lastSettledPoseRef = useRef<Map<string, TokenPose>>(new Map());
  const rafIdRef = useRef<number | null>(null);
  const timersRef = useRef<number[]>([]);

  gameRef.current = game;
  rotationRef.current = rotation;

  const handleRegisterNodes = useCallback((tokenId: string, nodes: PieceDomNodes | null) => {
    if (nodes) {
      pieceNodesRef.current.set(tokenId, nodes);
    } else {
      pieceNodesRef.current.delete(tokenId);
    }
  }, []);

  const positionsKey = useMemo(
    () =>
      `${game.id}|${game.players
        .map((p) => `${p.id}:${p.finishRank ?? ''}:${p.tokens.map((t) => t.progress).join(',')}`)
        .join('|')}`,
    [game.id, game.players],
  );

  // Synchronously detect tokens about to animate on Frame 0 so painter's order and CSS classes
  // never flicker or re-sort mid-flight.
  const effectiveMovingIds = useMemo<ReadonlySet<string>>(() => {
    const set = new Set(movingTokenIds);
    if (gameIdRef.current === game.id) {
      for (const p of game.players) {
        if (p.finishRank === 99) continue;
        for (const t of p.tokens) {
          const cur = visualProgress[t.id];
          if (cur !== undefined && cur !== t.progress) {
            set.add(t.id);
          }
        }
      }
    }
    return set;
  }, [movingTokenIds, game.id, game.players, visualProgress]);

  useEffect(() => {
    visualRef.current = visualProgress;
  }, [visualProgress]);

  useLayoutEffect(() => {
    const currentGame = gameRef.current;
    const activeRot = rotationRef.current;
    let cancelled = false;

    const resetNodeOverrides = (ids?: Iterable<string>, poses?: Map<string, TokenPose>) => {
      const targets = ids ?? pieceNodesRef.current.keys();
      for (const id of targets) {
        const nodes = pieceNodesRef.current.get(id);
        if (!nodes) continue;
        const pose = poses?.get(id);
        nodes.groupEl.style.transform = pose ? `translate(${pose.x}px, ${pose.y}px)` : '';
        nodes.scaleEl.style.transform = pose ? `scale(${pose.scale})` : '';
        nodes.bodyEl.style.transform = '';
        nodes.shadowEl.style.transform = '';
        nodes.shadowEl.style.opacity = '';
      }
    };

    const clearAnimations = () => {
      cancelled = true;
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      timersRef.current.forEach((id) => window.clearTimeout(id));
      timersRef.current = [];
    };

    if (gameIdRef.current !== currentGame.id) {
      clearAnimations();
      lastSettledPoseRef.current.clear();
      gameIdRef.current = currentGame.id;
      const fresh: Record<string, number> = {};
      for (const p of currentGame.players) {
        for (const t of p.tokens) fresh[t.id] = t.progress;
      }
      const freshPoses = computePosesForProgressMap(
        currentGame,
        fresh,
        trackLength,
        finishProgress,
        activeRot,
      );
      resetNodeOverrides(undefined, freshPoses);
      visualRef.current = fresh;
      setVisualProgress(fresh);
      setMovingTokenIds(new Set());
      onAnimatingChange?.(false);
      return;
    }

    const advances: Array<{
      id: string;
      color: PlayerColor;
      tokenIndex: number;
      from: number;
      to: number;
    }> = [];
    const captures: Array<{
      id: string;
      color: PlayerColor;
      tokenIndex: number;
      from: number;
      to: number;
    }> = [];
    const immediateSnaps: Record<string, number> = {};
    let hasImmediateSnaps = false;

    for (const p of currentGame.players) {
      const isForfeited = p.finishRank === 99;
      p.tokens.forEach((t, tokenIndex) => {
        const cur = visualRef.current[t.id];
        if (cur === undefined) {
          visualRef.current[t.id] = t.progress;
          immediateSnaps[t.id] = t.progress;
          hasImmediateSnaps = true;
          return;
        }
        if (isForfeited && t.progress !== cur) {
          immediateSnaps[t.id] = t.progress;
          visualRef.current[t.id] = t.progress;
          hasImmediateSnaps = true;
          return;
        }
        if (t.progress > cur) {
          advances.push({ id: t.id, color: p.color, tokenIndex, from: cur, to: t.progress });
        } else if (t.progress < cur) {
          captures.push({ id: t.id, color: p.color, tokenIndex, from: cur, to: t.progress });
        }
      });
    }

    if (hasImmediateSnaps) {
      setVisualProgress((prev) => ({ ...prev, ...immediateSnaps }));
    }

    if (advances.length === 0 && captures.length === 0) {
      setMovingTokenIds((prev) => (prev.size === 0 ? prev : new Set()));
      onAnimatingChange?.(false);
      return;
    }

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

    const finalProgressMap: Record<string, number> = {};
    for (const p of currentGame.players) {
      for (const t of p.tokens) finalProgressMap[t.id] = t.progress;
    }

    if (prefersReducedMotion) {
      clearAnimations();
      cancelled = false;
      onAnimatingChange?.(true);
      if (advances.some((a) => a.to >= finishProgress)) {
        soundFx.home();
      } else if (advances.length > 0) {
        soundFx.step(0);
      }
      if (captures.length > 0) {
        soundFx.capture(0.45);
      }
      visualRef.current = finalProgressMap;
      setVisualProgress(finalProgressMap);
      setMovingTokenIds(new Set());
      const tid = window.setTimeout(() => {
        if (!cancelled) onAnimatingChange?.(false);
      }, 180);
      timersRef.current.push(tid);
      return () => clearAnimations();
    }

    clearAnimations();
    cancelled = false;

    const currentPoses = computePosesForProgressMap(
      currentGame,
      visualRef.current,
      trackLength,
      finishProgress,
      activeRot,
    );
    const targetPoses = computePosesForProgressMap(
      currentGame,
      finalProgressMap,
      trackLength,
      finishProgress,
      activeRot,
    );

    const activeIds = new Set<string>([
      ...advances.map((a) => a.id),
      ...captures.map((c) => c.id),
    ]);
    setMovingTokenIds(activeIds);
    onAnimatingChange?.(true);

    const advancePlans = advances.map((adv) => {
      const isYardDeploy = adv.from === -1;
      const steps: number[] = [];
      if (isYardDeploy) {
        steps.push(0);
      } else {
        for (let s = adv.from + 1; s <= adv.to; s += 1) {
          steps.push(s);
        }
      }
      const stepCount = steps.length;
      const startPose =
        lastSettledPoseRef.current.get(adv.id) ??
        currentPoses.get(adv.id) ?? {
          x: 0,
          y: 0,
          scale: getPieceScale(isYardDeploy, false, 1, false),
        };
      const endPose =
        targetPoses.get(adv.id) ?? {
          x: startPose.x,
          y: startPose.y,
          scale: getPieceScale(false, adv.to >= finishProgress, 1, false),
        };

      const waypoints: Array<[number, number]> = [[startPose.x, startPose.y]];
      for (let i = 0; i < stepCount - 1; i += 1) {
        const [r, c] = getBoardCoords(adv.color, steps[i], adv.tokenIndex, trackLength);
        waypoints.push([c * 40 + 20, r * 40 + 20]);
      }
      waypoints.push([endPose.x, endPose.y]);

      const durationMs = isYardDeploy ? 300 : stepCount === 1 ? 240 : stepCount * 212;

      // Anchor t=0 pose before browser paint so zero snap occurs on touch
      const nodes = pieceNodesRef.current.get(adv.id);
      if (nodes) {
        nodes.groupEl.style.transform = `translate(${startPose.x}px, ${startPose.y}px)`;
        nodes.scaleEl.style.transform = `scale(${startPose.scale})`;
        nodes.bodyEl.style.transform = '';
        nodes.shadowEl.style.transform = '';
        nodes.shadowEl.style.opacity = '';
      }

      return {
        adv,
        isYardDeploy,
        steps,
        stepCount,
        startPose,
        endPose,
        waypoints,
        durationMs,
        lastPlayedStep: 0,
      };
    });

    // Play immediate step 0 audio right at touch start (0ms delay!)
    if (advancePlans.length > 0) {
      const firstPlan = advancePlans[0];
      if (firstPlan.stepCount === 1 && firstPlan.adv.to >= finishProgress) {
        soundFx.home();
      } else {
        soundFx.step(0);
      }
    }

    const maxAdvanceMs =
      advancePlans.length > 0 ? Math.max(...advancePlans.map((p) => p.durationMs)) : 0;
    const captureStartMs = captures.length > 0 ? (maxAdvanceMs > 0 ? maxAdvanceMs + 55 : 0) : 0;

    const capturePlans = captures.map((cap) => {
      const startPose =
        lastSettledPoseRef.current.get(cap.id) ??
        currentPoses.get(cap.id) ?? {
          x: 0,
          y: 0,
          scale: getPieceScale(false, false, 1, false),
        };
      const endPose =
        targetPoses.get(cap.id) ?? {
          x: startPose.x,
          y: startPose.y,
          scale: getPieceScale(cap.to < 0, false, 1, false),
        };

      const waypoints: Array<[number, number]> = [[startPose.x, startPose.y]];
      for (let s = cap.from - 1; s >= 0; s -= 1) {
        const [r, c] = getBoardCoords(cap.color, s, cap.tokenIndex, trackLength);
        waypoints.push([c * 40 + 20, r * 40 + 20]);
      }
      waypoints.push([endPose.x, endPose.y]);

      const cumLen: number[] = [0];
      let totalLen = 0;
      for (let i = 1; i < waypoints.length; i += 1) {
        totalLen += Math.hypot(
          waypoints[i][0] - waypoints[i - 1][0],
          waypoints[i][1] - waypoints[i - 1][1],
        );
        cumLen.push(totalLen);
      }
      const durationMs = Math.max(540, Math.min(1100, Math.round(totalLen * 0.78)));

      const nodes = pieceNodesRef.current.get(cap.id);
      if (nodes) {
        nodes.groupEl.style.transform = `translate(${startPose.x}px, ${startPose.y}px)`;
        nodes.scaleEl.style.transform = `scale(${startPose.scale})`;
      }

      return {
        cap,
        startPose,
        endPose,
        waypoints,
        cumLen,
        totalLen,
        durationMs,
        landedSoundPlayed: false,
      };
    });

    const longestCaptureMs =
      capturePlans.length > 0 ? Math.max(...capturePlans.map((p) => p.durationMs)) : 0;
    const totalAnimMs =
      capturePlans.length > 0 ? captureStartMs + longestCaptureMs : maxAdvanceMs;

    let captureSoundStarted = false;
    const startedAt = performance.now();

    const tick = (now: number) => {
      if (cancelled) return;
      const elapsed = Math.max(0, now - startedAt);

      for (const plan of advancePlans) {
        const nodes = pieceNodesRef.current.get(plan.adv.id);
        const globalT = Math.min(1, elapsed / plan.durationMs);
        const scaled = globalT * plan.stepCount;
        const k = Math.min(plan.stepCount - 1, Math.floor(scaled));
        const u = globalT >= 1 ? 1 : scaled - k;

        if (k > plan.lastPlayedStep) {
          plan.lastPlayedStep = k;
          const stepProg = plan.steps[k];
          visualRef.current[plan.adv.id] = plan.steps[k - 1] ?? plan.adv.from;
          if (stepProg >= finishProgress) {
            soundFx.home();
          } else {
            soundFx.step(k);
          }
        }

        if (nodes) {
          const cruiseV = 0.44;
          const v0 = k === 0 ? 0 : cruiseV;
          const v1 = k === plan.stepCount - 1 ? 0 : cruiseV;
          const easedU = globalT >= 1 ? 1 : hermiteStep(u, v0, v1);

          const p0 = plan.waypoints[k];
          const p1 = plan.waypoints[k + 1] ?? p0;
          const px = p0[0] + (p1[0] - p0[0]) * easedU;
          const py = p0[1] + (p1[1] - p0[1]) * easedU;

          const scaleT = easeInOutCubic(globalT);
          const curScale =
            plan.startPose.scale + (plan.endPose.scale - plan.startPose.scale) * scaleT;

          if (globalT < 1) {
            const lift = Math.sin(Math.PI * u);
            const arcHeight = plan.isYardDeploy ? 7.0 : 4.5;
            const hopY = -lift * arcHeight;
            const sx = 1 - lift * 0.015;
            const sy = 1 + lift * 0.022;
            const shScale = 1 - lift * 0.16;
            const shOp = 0.92 - lift * 0.24;

            nodes.groupEl.style.transform = `translate(${px.toFixed(2)}px, ${py.toFixed(2)}px)`;
            nodes.scaleEl.style.transform = `scale(${curScale.toFixed(4)})`;
            nodes.bodyEl.style.transform = `translate(0px, ${hopY.toFixed(2)}px) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
            nodes.shadowEl.style.transform = `scale(${shScale.toFixed(4)})`;
            nodes.shadowEl.style.opacity = shOp.toFixed(3);
          } else {
            visualRef.current[plan.adv.id] = plan.adv.to;
            nodes.groupEl.style.transform = `translate(${plan.endPose.x}px, ${plan.endPose.y}px)`;
            nodes.scaleEl.style.transform = `scale(${plan.endPose.scale})`;
            nodes.bodyEl.style.transform = '';
            nodes.shadowEl.style.transform = '';
            nodes.shadowEl.style.opacity = '';
          }
        }
      }

      if (capturePlans.length > 0 && elapsed >= captureStartMs) {
        if (!captureSoundStarted) {
          captureSoundStarted = true;
          soundFx.capture(longestCaptureMs / 1000);
        }

        const capElapsed = elapsed - captureStartMs;
        for (const plan of capturePlans) {
          const nodes = pieceNodesRef.current.get(plan.cap.id);
          const capT = Math.min(1, capElapsed / plan.durationMs);
          const eased = easeInOutCubic(capT);

          if (nodes) {
            if (capT < 1) {
              const [px, py] = samplePolyline(plan.waypoints, plan.cumLen, eased * plan.totalLen);
              const curScale =
                plan.startPose.scale + (plan.endPose.scale - plan.startPose.scale) * eased;
              const lift = Math.sin(Math.PI * capT);
              const hopY = -lift * 3.8;
              const shScale = 1 - lift * 0.12;

              nodes.groupEl.style.transform = `translate(${px.toFixed(2)}px, ${py.toFixed(2)}px)`;
              nodes.scaleEl.style.transform = `scale(${curScale.toFixed(4)})`;
              nodes.bodyEl.style.transform = `translate(0px, ${hopY.toFixed(2)}px)`;
              nodes.shadowEl.style.transform = `scale(${shScale.toFixed(4)})`;
              nodes.shadowEl.style.opacity = (0.9 - lift * 0.24).toFixed(3);
            } else {
              nodes.groupEl.style.transform = `translate(${plan.endPose.x}px, ${plan.endPose.y}px)`;
              nodes.scaleEl.style.transform = `scale(${plan.endPose.scale})`;
              nodes.bodyEl.style.transform = '';
              nodes.shadowEl.style.transform = '';
              nodes.shadowEl.style.opacity = '';
            }
          }

          if (capT >= 1 && !plan.landedSoundPlayed) {
            plan.landedSoundPlayed = true;
            visualRef.current[plan.cap.id] = plan.cap.to;
            soundFx.captureLand();
          }
        }
      }

      if (elapsed < totalAnimMs) {
        rafIdRef.current = requestAnimationFrame(tick);
      } else {
        rafIdRef.current = null;
        resetNodeOverrides(activeIds, targetPoses);
        visualRef.current = finalProgressMap;
        setVisualProgress(finalProgressMap);
        setMovingTokenIds(new Set());
        onAnimatingChange?.(false);
      }
    };

    rafIdRef.current = requestAnimationFrame(tick);

    return () => {
      clearAnimations();
      resetNodeOverrides(activeIds, targetPoses);
    };
  }, [positionsKey, finishProgress, trackLength, rotation, onAnimatingChange]);

  useEffect(() => {
    return () => {
      onAnimatingChange?.(false);
    };
  }, [onAnimatingChange]);

  const { sortedTokens, settledPoses } = useMemo<{
    sortedTokens: TokenRenderEntry[];
    settledPoses: Map<string, TokenPose>;
  }>(() => {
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

    const settled = new Map<string, TokenPose>();
    const entries = Array.from(map.values())
      .flatMap((group) =>
        group.map((entry, idxInGroup) => {
          const isFinished = entry.shownProgress >= finishProgress;
          const isYard = entry.shownProgress < 0;
          const isMoving = effectiveMovingIds.has(entry.token.id);
          const offset =
            isYard || isFinished
              ? ([0, 0] as [number, number])
              : getClusterOffset(idxInGroup, group.length, rotation);
          const finishPixelPos = isFinished
            ? getFinishSlotPixelCoords(entry.player.color, idxInGroup, group.length)
            : undefined;
          const baseX = finishPixelPos
            ? finishPixelPos[0]
            : isYard
              ? entry.col * 40
              : entry.col * 40 + 20;
          const baseY = finishPixelPos
            ? finishPixelPos[1]
            : isYard
              ? entry.row * 40
              : entry.row * 40 + 20;
          const x = baseX + offset[0];
          const y = baseY + offset[1];
          const isInteractive = entry.selectable && !disabled && !isMoving;
          const scale = getPieceScale(isYard, isFinished, group.length, isInteractive);

          if (!isMoving) {
            settled.set(entry.token.id, { x, y, scale });
          }

          return {
            ...entry,
            groupSize: group.length,
            offset,
            finishPixelPos,
            _screenY: getScreenY(x, y),
            _isMoving: isMoving ? 1 : 0,
          };
        }),
      )
      .sort((a, b) => {
        if (a._isMoving !== b._isMoving) return a._isMoving - b._isMoving;
        if (a.cellKey === b.cellKey && a.selectable !== b.selectable) {
          return Number(a.selectable) - Number(b.selectable);
        }
        if (a._screenY !== b._screenY) return a._screenY - b._screenY;
        return a.token.id.localeCompare(b.token.id);
      });

    return { sortedTokens: entries, settledPoses: settled };
  }, [
    game.players,
    visualProgress,
    legal,
    disabled,
    trackLength,
    finishProgress,
    rotation,
    effectiveMovingIds,
  ]);

  useLayoutEffect(() => {
    for (const [id, pose] of settledPoses) {
      lastSettledPoseRef.current.set(id, pose);
    }
  }, [settledPoses]);

  return (
    <div className="board-frame">
      <svg
        className="ludo-svg"
        viewBox="0 0 600 600"
        role="group"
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
            rotation={rotation}
          />

          <PieceLayer
            tokens={sortedTokens}
            finishProgress={finishProgress}
            disabled={disabled}
            movingTokenIds={effectiveMovingIds}
            rotation={rotation}
            onMove={onMove}
            onRegisterNodes={handleRegisterNodes}
          />
        </g>
      </svg>
    </div>
  );
};
