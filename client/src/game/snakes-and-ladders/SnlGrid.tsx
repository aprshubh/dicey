import React from 'react';
import {
  SNL_BOARD_SIZE,
  SNL_CELL_PX,
  SNL_LADDERS_MAP,
  SNL_SNAKES_MAP,
} from './snl.constants.js';
import { squareToGrid } from './snl.coordinates.js';

/**
 * 10x10 zig-zag Snakes & Ladders board grid (600x600 viewBox).
 * Uses warm classic board tones with subtle highlights for Start (1), Finish (100),
 * ladder bases, and snake heads in both light and dark themes.
 */
const TILE_PALETTE = [
  'var(--snl-tile-a, #fffbeb)',
  'var(--snl-tile-b, #fef3c7)',
  'var(--snl-tile-c, #ecfdf5)',
  'var(--snl-tile-d, #eff6ff)',
  'var(--snl-tile-e, #fdf2f8)',
];

const SQUARES = Array.from({ length: SNL_BOARD_SIZE }, (_, idx) => idx + 1);

export const SnlGrid: React.FC = () => {
  return (
    <g aria-hidden="true">
      {SQUARES.map((sq) => {
        const [row, col] = squareToGrid(sq);
        const x = col * SNL_CELL_PX;
        const y = row * SNL_CELL_PX;
        const isStart = sq === 1;
        const isFinish = sq === SNL_BOARD_SIZE;
        const isLadderBase = SNL_LADDERS_MAP[sq] !== undefined;
        const isSnakeHead = SNL_SNAKES_MAP[sq] !== undefined;

        let fill = TILE_PALETTE[(row * 3 + col) % TILE_PALETTE.length];
        if (isFinish) {
          fill = 'url(#snl-finish-grad)';
        } else if (isStart) {
          fill = 'url(#snl-start-grad)';
        } else if (isLadderBase) {
          fill = 'var(--snl-tile-ladder, #dcfce7)';
        } else if (isSnakeHead) {
          fill = 'var(--snl-tile-snake, #fee2e2)';
        }

        const isRowTurn = sq % 10 === 0 && sq < SNL_BOARD_SIZE;

        return (
          <g key={sq}>
            <rect
              x={x}
              y={y}
              width={SNL_CELL_PX}
              height={SNL_CELL_PX}
              fill={fill}
              stroke="var(--snl-grid-stroke, rgba(17, 17, 20, 0.16))"
              strokeWidth="1.2"
            />
            <text
              x={x + 6}
              y={y + 15}
              fontSize={isFinish ? '12.5' : '11'}
              fontWeight="800"
              fontFamily="var(--font-display, system-ui, sans-serif)"
              fill={
                isFinish
                  ? '#78350f'
                  : isStart
                    ? '#14532d'
                    : isSnakeHead
                      ? 'var(--snl-snake-text, #991b1b)'
                      : isLadderBase
                        ? 'var(--snl-ladder-text, #166534)'
                        : 'var(--snl-num-color, rgba(17, 17, 20, 0.65))'
              }
            >
              {sq}
            </text>

            {/* Start badge on Square 1 */}
            {isStart && (
              <text
                x={x + SNL_CELL_PX / 2}
                y={y + SNL_CELL_PX - 8}
                textAnchor="middle"
                fontSize="8.5"
                fontWeight="900"
                letterSpacing="0.06em"
                fill="#14532d"
              >
                START
              </text>
            )}

            {/* Trophy crown on Square 100 */}
            {isFinish && (
              <path
                d={`M ${x + 20} ${y + 44} L ${x + 17} ${y + 27} L ${x + 25} ${y + 33} L ${x + 30} ${y + 23} L ${x + 35} ${y + 33} L ${x + 43} ${y + 27} L ${x + 40} ${y + 44} Z`}
                fill="#f59e0b"
                stroke="#78350f"
                strokeWidth="1.6"
                strokeLinejoin="round"
              />
            )}

            {/* Subtle upward chevron at row turn squares (10, 20, ..., 90) */}
            {isRowTurn && (
              <path
                d={`M ${x + SNL_CELL_PX - 12} ${y + 13} L ${x + SNL_CELL_PX - 8} ${y + 8} L ${x + SNL_CELL_PX - 4} ${y + 13}`}
                fill="none"
                stroke="var(--snl-num-color, rgba(17, 17, 20, 0.35))"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
          </g>
        );
      })}
    </g>
  );
};
