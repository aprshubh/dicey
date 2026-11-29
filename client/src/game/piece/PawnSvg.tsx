import React from 'react';
import { COLOR_PALETTE } from '../../constants/colors.js';
import type { PlayerColor } from '../../types.js';

export interface PawnSvgProps {
  color: PlayerColor;
  scale?: number;
  isMoving?: boolean;
  isInteractive?: boolean;
  scaleRef?: React.Ref<SVGGElement>;
  bodyRef?: React.Ref<SVGGElement>;
  shadowRef?: React.Ref<SVGGElement>;
}

/**
 * Shared 3D Neo-Brutalist Game Pawn artwork used on both Ludo and Snakes & Ladders boards.
 * Keeps stable DOM nodes (never remounting SVG filters mid-hop) so 60/120fps animations stay silky smooth.
 */
export const PawnSvg: React.FC<PawnSvgProps> = ({
  color,
  scale = 1,
  isMoving = false,
  isInteractive = false,
  scaleRef,
  bodyRef,
  shadowRef,
}) => {
  const pal = COLOR_PALETTE[color];

  return (
    <g
      ref={scaleRef}
      className={isMoving ? 'pawn-scale pawn-scale-moving' : 'pawn-scale'}
      style={{ transform: `scale(${scale})` }}
    >
      <g ref={shadowRef} className="pawn-shadow">
        <ellipse cx="1.6" cy="7.2" rx="13.8" ry="6.2" fill="url(#pawn-shadow-grad)" />
        <ellipse cx="0.3" cy="6.1" rx="10.4" ry="4.4" fill="#111114" opacity="0.34" />
      </g>

      <g
        ref={bodyRef}
        className={
          isMoving
            ? 'pawn-body pawn-body-moving'
            : isInteractive
              ? 'pawn-body pawn-body-legal'
              : 'pawn-body'
        }
      >
        <g className="pawn-interact" filter="url(#pawn-shadow)">
          <ellipse cx="0" cy="4.4" rx="11.2" ry="4.5" fill={`url(#pawn-base-${color})`} />
          <ellipse cx="0" cy="3.0" rx="10.7" ry="4.1" fill={`url(#pawn-body-${color})`} />
          <path
            d="M -8.2 2.4 A 8.4 3.1 0 0 1 6.0 0.8"
            fill="none"
            stroke="#ffffff"
            strokeWidth="1.2"
            strokeLinecap="round"
            opacity="0.62"
          />
          <path
            d="M -8.8 3.1 C -7.0 -1.0 -5.5 -4.8 -4.4 -8.6 L 4.4 -8.6 C 5.5 -4.8 7.0 -1.0 8.8 3.1 A 8.8 3.2 0 0 1 -8.8 3.1 Z"
            fill={`url(#pawn-body-${color})`}
          />
          <path
            d="M -5.8 2.2 C -4.6 -1.2 -3.6 -4.5 -2.8 -7.6 L -1.0 -7.6 C -1.7 -4.4 -2.5 -1.1 -3.3 2.5 Z"
            fill="#ffffff"
            opacity="0.38"
          />
          <path
            d="M 3.5 -7.6 C 4.5 -4.4 5.7 -1.1 7.2 2.4 A 8.8 3.2 0 0 1 4.1 3.1 C 3.2 -0.6 2.5 -4.1 2.0 -7.6 Z"
            fill={pal.deep}
            opacity="0.22"
          />
          <ellipse cx="0" cy="-7.9" rx="5.2" ry="1.8" fill={pal.deep} opacity="0.26" />
          <ellipse cx="0" cy="-8.7" rx="5.1" ry="1.75" fill={pal.light} />
          <circle cx="0" cy="-14.4" r="7.4" fill={`url(#pawn-head-${color})`} />
          <path
            d="M -4.2 -9.4 A 6.2 6.2 0 0 0 4.6 -9.8"
            fill="none"
            stroke={pal.highlight}
            strokeWidth="1.15"
            strokeLinecap="round"
            opacity="0.6"
          />
          <ellipse
            cx="-2.4"
            cy="-17.0"
            rx="2.7"
            ry="1.5"
            transform="rotate(-32 -2.4 -17.0)"
            fill="#ffffff"
            opacity="0.92"
          />
          <circle cx="-4.2" cy="-14.2" r="0.95" fill="#ffffff" opacity="0.72" />
        </g>
      </g>
    </g>
  );
};
