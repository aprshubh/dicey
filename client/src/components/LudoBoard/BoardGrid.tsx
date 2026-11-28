import React from 'react';
import type { PlayerColor } from '../../types.js';
import {
  BOARD_BASES,
  COLOR_PALETTE,
  HOME_PATHS,
  SAFE_CELLS,
  TRACK_PATH,
} from './board.constants.js';

interface BoardGridProps {
  activeColor?: PlayerColor;
  isGameFinished: boolean;
}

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

export const BoardGrid: React.FC<BoardGridProps> = ({ activeColor, isGameFinished }) => {
  return (
    <>
      {/* 4 Corner Yards */}
      {BOARD_BASES.map((base) => {
        const isTurn = activeColor === base.color && !isGameFinished;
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
            {/* Open inner court (no socket circles so 3D pawns stand freely) */}
            <rect
              x={base.x + 34}
              y={base.y + 34}
              width="172"
              height="172"
              rx="22"
              fill="var(--board-surface, #ffffff)"
              filter="url(#yard-card-shadow)"
            />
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
        const fill = startColor ? COLOR_PALETTE[startColor].main : 'var(--board-surface, #ffffff)';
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
              stroke="var(--board-cell-stroke, #cbd5e1)"
              strokeWidth="1.2"
            />
            {isSafe &&
              renderStar(
                cx,
                cy,
                startColor ? '#ffffff' : 'var(--board-star-neutral, #94a3b8)',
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

      {/* Center Finish Crown (240..360) — clean borderless gradients with crisp inner dividers */}
      <g>
        <polygon points="240,240 360,240 300,300" fill="url(#grad-green)" />
        <polygon points="360,240 360,360 300,300" fill="url(#grad-yellow)" />
        <polygon points="360,360 240,360 300,300" fill="url(#grad-blue)" />
        <polygon points="240,360 240,240 300,300" fill="url(#grad-red)" />
        {/* Crisp subtle diagonal dividers (no miter corner spikes) */}
        <line x1="241" y1="241" x2="359" y2="359" stroke="#ffffff" strokeOpacity="0.55" strokeWidth="1.5" strokeLinecap="round" />
        <line x1="359" y1="241" x2="241" y2="359" stroke="#ffffff" strokeOpacity="0.55" strokeWidth="1.5" strokeLinecap="round" />
        {/* Clean outer frame aligned with grid cells */}
        <rect
          x="240"
          y="240"
          width="120"
          height="120"
          fill="none"
          stroke="var(--board-cell-stroke, #cbd5e1)"
          strokeWidth="1.2"
        />
        {/* Clean glossy trophy medallion */}
        <circle
          cx="300"
          cy="300"
          r="21"
          fill="var(--board-surface, #ffffff)"
          filter="url(#yard-card-shadow)"
        />
        <circle
          cx="300"
          cy="300"
          r="17"
          fill="none"
          stroke="#ffc933"
          strokeWidth="2"
          opacity="0.85"
        />
        {renderStar(300, 300, '#f5b800', 'center-crown-star')}
      </g>

      {/* Subtle inner board edge (outer Neo-Brutalist border lives on .board-frame) */}
      <rect
        x="0.75"
        y="0.75"
        width="598.5"
        height="598.5"
        rx="14"
        fill="none"
        stroke="var(--border-subtle, rgba(24, 24, 27, 0.14))"
        strokeWidth="1.5"
        pointerEvents="none"
      />
    </>
  );
};
