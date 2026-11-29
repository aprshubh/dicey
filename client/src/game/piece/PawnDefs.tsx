import React from 'react';
import { COLOR_PALETTE } from '../../constants/colors.js';
import type { PlayerColor } from '../../types.js';

/**
 * Shared SVG <defs> for 3D Neo-Brutalist Game Pawns, used by both Ludo and Snakes & Ladders boards.
 */
export const PawnDefs: React.FC = () => (
  <>
    <filter id="pawn-shadow" x="-35%" y="-35%" width="170%" height="170%">
      <feDropShadow dx="0" dy="1.4" stdDeviation="1.35" floodColor="#111114" floodOpacity="0.3" />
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
          <radialGradient id={`pawn-head-${c}`} cx="38%" cy="32%" r="68%" fx="30%" fy="24%">
            <stop offset="0%" stopColor={pal.highlight} />
            <stop offset="28%" stopColor={pal.light} />
            <stop offset="68%" stopColor={pal.main} />
            <stop offset="100%" stopColor={pal.dark} />
          </radialGradient>
          <linearGradient id={`pawn-body-${c}`} x1="0" y1="0" x2="100%" y2="12%">
            <stop offset="0%" stopColor={pal.dark} />
            <stop offset="26%" stopColor={pal.light} />
            <stop offset="56%" stopColor={pal.main} />
            <stop offset="86%" stopColor={pal.dark} />
            <stop offset="100%" stopColor={pal.deep} />
          </linearGradient>
          <linearGradient id={`pawn-base-${c}`} x1="0" y1="0" x2="100%" y2="0%">
            <stop offset="0%" stopColor={pal.deep} />
            <stop offset="32%" stopColor={pal.main} />
            <stop offset="72%" stopColor={pal.dark} />
            <stop offset="100%" stopColor={pal.deep} />
          </linearGradient>
        </React.Fragment>
      );
    })}
  </>
);
