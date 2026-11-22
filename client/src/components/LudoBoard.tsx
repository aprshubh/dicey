import React, { useEffect, useMemo, useRef, useState } from 'react';
import { getLegalTokenIdsForGame, OFFLINE_TRACK_LENGTH } from '../engine/offlineLudo.js';
import type { GameState, PlayerColor } from '../types.js';
import { soundFx } from '../utils/sound.js';

export const COLOR_PALETTE: Record<
  PlayerColor,
  {
    main: string;
    dark: string;
    light: string;
    tint: string;
    label: string;
  }
> = {
  red: {
    main: '#ff5c6c',
    dark: '#d93648',
    light: '#ff8a96',
    tint: '#ffe8eb',
    label: 'Coral Red',
  },
  green: {
    main: '#2ec971',
    dark: '#1b9a52',
    light: '#64e39b',
    tint: '#e1faec',
    label: 'Mint Green',
  },
  yellow: {
    main: '#ffc933',
    dark: '#d99e00',
    light: '#ffdf75',
    tint: '#fff7d6',
    label: 'Sun Yellow',
  },
  blue: {
    main: '#22a7f2',
    dark: '#007acc',
    light: '#5cc4ff',
    tint: '#e0f4ff',
    label: 'Sky Blue',
  },
};

// Clockwise 52-cell outer loop starting at Red's start square [6, 1]
export const TRACK_PATH: Array<[number, number]> = [
  ...Array.from({ length: 5 }, (_, i): [number, number] => [6, i + 1]),
  ...Array.from({ length: 6 }, (_, i): [number, number] => [5 - i, 6]),
  [0, 7],
  [0, 8],
  ...Array.from({ length: 5 }, (_, i): [number, number] => [i + 1, 8]),
  ...Array.from({ length: 6 }, (_, i): [number, number] => [6, i + 9]),
  [7, 14],
  [8, 14],
  ...Array.from({ length: 5 }, (_, i): [number, number] => [8, 13 - i]),
  ...Array.from({ length: 6 }, (_, i): [number, number] => [9 + i, 8]),
  [14, 7],
  [14, 6],
  ...Array.from({ length: 5 }, (_, i): [number, number] => [13 - i, 6]),
  ...Array.from({ length: 6 }, (_, i): [number, number] => [8, 5 - i]),
  [7, 0],
  [6, 0],
];

export const START_OFFSET: Record<PlayerColor, number> = {
  red: 0,
  green: 13,
  yellow: 26,
  blue: 39,
};

export const SAFE_CELLS = new Set([0, 8, 13, 21, 26, 34, 39, 47]);

export const HOME_PATHS: Record<PlayerColor, Array<[number, number]>> = {
  red: Array.from({ length: 5 }, (_, i): [number, number] => [7, i + 1]),
  green: Array.from({ length: 5 }, (_, i): [number, number] => [i + 1, 7]),
  yellow: Array.from({ length: 5 }, (_, i): [number, number] => [7, 13 - i]),
  blue: Array.from({ length: 5 }, (_, i): [number, number] => [13 - i, 7]),
};

const BASE_SLOTS: Record<PlayerColor, Array<[number, number]>> = {
  red: [
    [1.85, 1.85],
    [1.85, 4.15],
    [4.15, 1.85],
    [4.15, 4.15],
  ],
  green: [
    [1.85, 10.85],
    [1.85, 13.15],
    [4.15, 10.85],
    [4.15, 13.15],
  ],
  yellow: [
    [10.85, 10.85],
    [10.85, 13.15],
    [13.15, 10.85],
    [13.15, 13.15],
  ],
  blue: [
    [10.85, 1.85],
    [10.85, 4.15],
    [13.15, 1.85],
    [13.15, 4.15],
  ],
};

const FINISH_POINTS: Record<PlayerColor, [number, number]> = {
  red: [7, 6.25],
  green: [6.25, 7],
  yellow: [7, 7.75],
  blue: [7.75, 7],
};

export const getBoardCoords = (
  color: PlayerColor,
  progress: number,
  tokenIndex: number,
  trackLength: number
): [number, number] => {
  if (progress < 0) {
    return BASE_SLOTS[color][tokenIndex] ?? [2, 2];
  }
  if (progress < trackLength) {
    return TRACK_PATH[(START_OFFSET[color] + progress) % 52];
  }
  const homeIdx = progress - trackLength;
  if (homeIdx < 5) {
    return HOME_PATHS[color][homeIdx];
  }
  return FINISH_POINTS[color];
};

// Legal moves helper for Online games (matches server/src/game/game.engine.ts and offlineLudo.ts)
export const legalMovesForOnline = (game: GameState | null, userId: string): Set<string> => {
  if (!game || game.phase !== 'awaiting_move' || game.diceValue === null) return new Set();
  return new Set(getLegalTokenIdsForGame(game, userId, game.diceValue));
};

export const BOARD_PERSPECTIVE: Record<
  PlayerColor,
  {
    rotation: number;
    topLeft: PlayerColor;
    topRight: PlayerColor;
    bottomLeft: PlayerColor;
    bottomRight: PlayerColor;
  }
> = {
  blue: { rotation: 0, topLeft: 'red', topRight: 'green', bottomLeft: 'blue', bottomRight: 'yellow' },
  yellow: { rotation: 90, topLeft: 'blue', topRight: 'red', bottomLeft: 'yellow', bottomRight: 'green' },
  green: { rotation: 180, topLeft: 'yellow', topRight: 'blue', bottomLeft: 'green', bottomRight: 'red' },
  red: { rotation: 270, topLeft: 'green', topRight: 'yellow', bottomLeft: 'red', bottomRight: 'blue' },
};

interface LudoBoardProps {
  game: GameState;
  legal: Set<string>;
  disabled: boolean;
  trackLength?: number;
  perspectiveColor?: PlayerColor;
  onMove: (tokenId: string) => void;
  onAnimatingChange?: (animating: boolean) => void;
}

const CLUSTER_OFFSETS: Record<number, Array<[number, number]>> = {
  1: [[0, 0]],
  2: [
    [-7, -4],
    [7, 4],
  ],
  3: [
    [0, -7],
    [-7.5, 5.5],
    [7.5, 5.5],
  ],
  4: [
    [-6.5, -6.5],
    [6.5, -6.5],
    [-6.5, 6.5],
    [6.5, 6.5],
  ],
};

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
      onAnimatingChange?.(false);
      return;
    }

    // Find tokens whose target progress changed
    const advances: Array<{ id: string; from: number; to: number }> = [];
    const captures: Array<{ id: string }> = [];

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
          captures.push({ id: t.id });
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

      const STEP_MS = 220;
      steps.forEach((stepProgress, idx) => {
        const delay = idx * STEP_MS;
        const tid = window.setTimeout(() => {
          setHoppingTokenId(adv.id);
          soundFx.step(idx);
          setVisualProgress((prev) => ({ ...prev, [adv.id]: stepProgress }));
        }, delay);
        timersRef.current.push(tid);
      });

      totalDuration = Math.max(totalDuration, steps.length * STEP_MS);
    }

    if (captures.length > 0) {
      const capTid = window.setTimeout(() => {
        soundFx.capture();
        setVisualProgress((prev) => {
          const next = { ...prev };
          for (const cap of captures) next[cap.id] = -1;
          return next;
        });
      }, Math.max(0, totalDuration - 30));
      timersRef.current.push(capTid);
    }

    const doneTid = window.setTimeout(() => {
      setHoppingTokenId(null);
      onAnimatingChange?.(false);
    }, totalDuration + 140);
    timersRef.current.push(doneTid);

    return () => {
      clearTimers();
    };
  }, [positionsKey, onAnimatingChange]);

  // Ensure parent animating flag resets if board unmounts mid-hop
  useEffect(() => {
    return () => {
      onAnimatingChange?.(false);
    };
  }, [onAnimatingChange]);

  const bases: Array<{ color: PlayerColor; x: number; y: number }> = [
    { color: 'red', x: 0, y: 0 },
    { color: 'green', x: 360, y: 0 },
    { color: 'blue', x: 0, y: 360 },
    { color: 'yellow', x: 360, y: 360 },
  ];

  const cellGroups = useMemo(() => {
    const items = game.players.flatMap((player) =>
      player.tokens.map((token, tokenIndex) => {
        const shownProgress = visualProgress[token.id] ?? token.progress;
        const [row, col] = getBoardCoords(player.color, shownProgress, tokenIndex, trackLength);
        const cellKey =
          shownProgress < 0
            ? `yard-${player.color}-${tokenIndex}`
            : shownProgress >= finishProgress
              ? `finish-${player.color}-${tokenIndex}`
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
    return map;
  }, [game.players, visualProgress, legal, trackLength, finishProgress]);

  const renderStar = (cx: number, cy: number, fill: string, key: string) => (
    <path
      key={key}
      d={`M ${cx} ${cy - 10} L ${cx + 2.9} ${cy - 3.1} L ${cx + 10} ${cy - 2.6} L ${cx + 4.5} ${cy + 1.9} L ${cx + 6.2} ${cy + 9} L ${cx} ${cy + 5} L ${cx - 6.2} ${cy + 9} L ${cx - 4.5} ${cy + 1.9} L ${cx - 10} ${cy - 2.6} L ${cx - 2.9} ${cy - 3.1} Z`}
      fill={fill}
      pointerEvents="none"
    />
  );

  // Entry arrows pointing into colored home lanes
  const renderEntryArrow = (
    cx: number,
    cy: number,
    rotation: number,
    fill: string,
    key: string
  ) => (
    <path
      key={key}
      d="M -7 -5 L 2 -5 L 2 -9 L 9 0 L 2 9 L 2 5 L -7 5 Z"
      transform={`translate(${cx}, ${cy}) rotate(${rotation})`}
      fill={fill}
      opacity="0.72"
      pointerEvents="none"
    />
  );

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

        {/* Crisp white board base */}
        <rect width="600" height="600" rx="18" fill="#ffffff" />

        <g transform={rotation ? `rotate(${rotation} 300 300)` : undefined}>
        {/* 4 Corner Yards */}
        {bases.map((base) => {
          const pal = COLOR_PALETTE[base.color];
          const isTurn = currentPlayer?.color === base.color && game.phase !== 'finished';
          const slots = BASE_SLOTS[base.color];
          return (
            <g key={base.color}>
              <rect
                x={base.x}
                y={base.y}
                width="240"
                height="240"
                rx="14"
                fill={`url(#grad-${base.color})`}
              />
              {isTurn && (
                <rect
                  x={base.x + 3}
                  y={base.y + 3}
                  width="234"
                  height="234"
                  rx="12"
                  fill="none"
                  stroke="#fde047"
                  strokeWidth="5"
                  className="yard-turn-glow"
                />
              )}
              {/* White inner court */}
              <rect
                x={base.x + 34}
                y={base.y + 34}
                width="172"
                height="172"
                rx="22"
                fill="#ffffff"
                filter="url(#yard-card-shadow)"
              />
              {/* 4 Token sockets */}
              {slots.map(([sRow, sCol], idx) => (
                <g key={`${base.color}-socket-${idx}`}>
                  <circle
                    cx={sCol * 40}
                    cy={sRow * 40}
                    r="21"
                    fill={pal.tint}
                    stroke={pal.main}
                    strokeWidth="2.5"
                  />
                  <circle
                    cx={sCol * 40}
                    cy={sRow * 40}
                    r="15"
                    fill="#ffffff"
                    opacity="0.65"
                  />
                </g>
              ))}
            </g>
          );
        })}

        {/* 52-Cell Outer Track */}
        {TRACK_PATH.map(([row, col], index) => {
          const startColor: PlayerColor | null =
            index === 0
              ? 'red'
              : index === 13
                ? 'green'
                : index === 26
                  ? 'yellow'
                  : index === 39
                    ? 'blue'
                    : null;
          const isSafe = SAFE_CELLS.has(index);
          const fill = startColor ? COLOR_PALETTE[startColor].main : '#ffffff';
          const cx = col * 40 + 20;
          const cy = row * 40 + 20;

          return (
            <g key={`track-${index}`}>
              <rect
                x={col * 40}
                y={row * 40}
                width="40"
                height="40"
                fill={fill}
                stroke="#cbd5e1"
                strokeWidth="1.2"
              />
              {isSafe &&
                renderStar(
                  cx,
                  cy,
                  startColor ? '#ffffff' : '#94a3b8',
                  `star-${index}`
                )}
              {index === 50 && renderEntryArrow(cx, cy, 0, COLOR_PALETTE.red.main, 'arrow-red')}
              {index === 11 && renderEntryArrow(cx, cy, 90, COLOR_PALETTE.green.main, 'arrow-green')}
              {index === 24 && renderEntryArrow(cx, cy, 180, COLOR_PALETTE.yellow.main, 'arrow-yellow')}
              {index === 37 && renderEntryArrow(cx, cy, 270, COLOR_PALETTE.blue.main, 'arrow-blue')}
            </g>
          );
        })}

        {/* Colored Home Stretch Lanes */}
        {(Object.entries(HOME_PATHS) as Array<[PlayerColor, Array<[number, number]>]>).flatMap(
          ([color, path]) =>
            path.map(([row, col], idx) => (
              <rect
                key={`${color}-home-${idx}`}
                x={col * 40}
                y={row * 40}
                width="40"
                height="40"
                fill={COLOR_PALETTE[color].main}
                stroke="#ffffff99"
                strokeWidth="1.2"
              />
            ))
        )}

        {/* Center Finish Crown (240..360) */}
        <g>
          <polygon points="240,240 360,240 300,300" fill={COLOR_PALETTE.green.main} stroke="#111114" strokeWidth="2.5" />
          <polygon points="360,240 360,360 300,300" fill={COLOR_PALETTE.yellow.main} stroke="#111114" strokeWidth="2.5" />
          <polygon points="360,360 240,360 300,300" fill={COLOR_PALETTE.blue.main} stroke="#111114" strokeWidth="2.5" />
          <polygon points="240,360 240,240 300,300" fill={COLOR_PALETTE.red.main} stroke="#111114" strokeWidth="2.5" />
          <circle cx="300" cy="300" r="22" fill="#111114" stroke="#c8ff00" strokeWidth="3" />
          {renderStar(300, 300, '#c8ff00', 'center-crown-star')}
        </g>

        {/* Outer board border */}
        <rect
          x="1"
          y="1"
          width="598"
          height="598"
          rx="16"
          fill="none"
          stroke="#111114"
          strokeWidth="3"
          pointerEvents="none"
        />

        {/* Player Pawns — render non-selectable first, selectable on top so taps always hit legal tokens */}
        {Array.from(cellGroups.values())
          .flatMap((group) => {
            const offsets = CLUSTER_OFFSETS[Math.min(4, group.length)] ?? CLUSTER_OFFSETS[4];
            return group.map((entry, idxInGroup) => ({
              ...entry,
              groupSize: group.length,
              offset: offsets[idxInGroup] ?? [0, 0],
            }));
          })
          .sort((a, b) => Number(a.selectable) - Number(b.selectable))
          .map(({ player, token, shownProgress, tokenIndex, row, col, selectable, groupSize, offset }) => {
            const isYard = shownProgress < 0;
            const isFinished = shownProgress >= finishProgress;
            const [dx, dy] = isYard || isFinished ? [0, 0] : offset;
            const baseX = isYard ? col * 40 : col * 40 + 20;
            const baseY = isYard ? row * 40 : row * 40 + 20;
            const x = baseX + dx;
            const y = baseY + dy;
            const isInteractive = selectable && !disabled;
            const isHopping = hoppingTokenId === token.id;
            const pal = COLOR_PALETTE[player.color];
            const scale = isFinished ? 0.72 : groupSize > 1 && !isInteractive ? 0.8 : isInteractive ? 1.08 : 0.96;

            return (
              <g
                key={token.id}
                role={isInteractive ? 'button' : undefined}
                tabIndex={isInteractive ? 0 : -1}
                aria-label={`${player.name} pawn ${tokenIndex + 1}${isInteractive ? ', tap to move' : ''}`}
                className={[
                  'pawn-group',
                  isInteractive ? 'pawn-selectable' : '',
                  isHopping ? 'pawn-hopping' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                transform={`translate(${x}, ${y})`}
                onClick={() => isInteractive && onMove(token.id)}
                onKeyDown={(e) => {
                  if ((e.key === 'Enter' || e.key === ' ') && isInteractive) {
                    e.preventDefault();
                    onMove(token.id);
                  }
                }}
              >
                {/* Invisible generous tap hitbox on mobile */}
                {isInteractive && <circle cx="0" cy="0" r="24" fill="transparent" />}

                {/* Pulsing acid-lime / ink selection halo */}
                {isInteractive && (
                  <circle
                    cx="0"
                    cy="0"
                    r="19.5"
                    fill="none"
                    stroke="#111114"
                    strokeWidth="3.5"
                    strokeDasharray="6 4"
                    className="pawn-pulse-ring"
                  />
                )}

                {/* Crisp Neo-Brutalist Ludo Pawn Pin (counter-rotated to stay upright) */}
                <g transform={`rotate(${-rotation}) scale(${scale})`}>
                  {/* Hard offset ink drop shadow */}
                  <circle cx="2" cy="2.5" r="14.2" fill="#111114" opacity="0.28" />
                  {/* Outer ink rim */}
                  <circle cx="0" cy="0" r="14.5" fill="#111114" />
                  {/* Crisp white ring */}
                  <circle cx="0" cy="0" r="12.2" fill="#ffffff" />
                  {/* Bold sticker body */}
                  <circle cx="0" cy="0" r="10.2" fill={pal.main} />
                  {/* Inner jewel dot */}
                  <circle cx="0" cy="0" r="4.8" fill="#ffffff" />
                  <circle cx="0" cy="0" r="2.6" fill="#111114" />
                </g>
              </g>
            );
          })}
        </g>
      </svg>
    </div>
  );
};
