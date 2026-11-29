import React from 'react';
import { SNL_LADDERS } from './snl.constants.js';
import { squareToPixel } from './snl.coordinates.js';

/**
 * Renders wooden arcade ladders between bottom and top squares.
 */
export const LaddersOverlay: React.FC = () => {
  return (
    <g className="snl-ladders" pointerEvents="none" filter="url(#snl-overlay-shadow)">
      {SNL_LADDERS.map(({ from, to }) => {
        const start = squareToPixel(from);
        const end = squareToPixel(to);
        const dx = end.x - start.x;
        const dy = end.y - start.y;
        const len = Math.hypot(dx, dy) || 1;
        const ux = dx / len;
        const uy = dy / len;
        // Perpendicular half-width for the two rails
        const halfWidth = 8.5;
        const nx = -uy * halfWidth;
        const ny = ux * halfWidth;

        // Trim slightly at ends so numbers remain readable
        const trim = 8;
        const sx = start.x + ux * trim;
        const sy = start.y + uy * trim;
        const ex = end.x - ux * trim;
        const ey = end.y - uy * trim;

        const usableLen = Math.max(20, len - trim * 2);
        const rungCount = Math.max(3, Math.floor(usableLen / 20));
        const rungs = Array.from({ length: rungCount }, (_, idx) => {
          const t = (idx + 1) / (rungCount + 1);
          const cx = sx + (ex - sx) * t;
          const cy = sy + (ey - sy) * t;
          return {
            x1: cx - nx,
            y1: cy - ny,
            x2: cx + nx,
            y2: cy + ny,
          };
        });

        return (
          <g key={`ladder-${from}-${to}`} opacity="0.92">
            {/* Rungs (dark outline + warm wood inner) */}
            {rungs.map((r, idx) => (
              <React.Fragment key={idx}>
                <line
                  x1={r.x1}
                  y1={r.y1}
                  x2={r.x2}
                  y2={r.y2}
                  stroke="#5c3317"
                  strokeWidth="5"
                  strokeLinecap="round"
                />
                <line
                  x1={r.x1}
                  y1={r.y1}
                  x2={r.x2}
                  y2={r.y2}
                  stroke="#d97706"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                />
              </React.Fragment>
            ))}

            {/* Left Rail */}
            <line
              x1={sx - nx}
              y1={sy - ny}
              x2={ex - nx}
              y2={ey - ny}
              stroke="#5c3317"
              strokeWidth="6.2"
              strokeLinecap="round"
            />
            <line
              x1={sx - nx}
              y1={sy - ny}
              x2={ex - nx}
              y2={ey - ny}
              stroke="#f59e0b"
              strokeWidth="3.4"
              strokeLinecap="round"
            />

            {/* Right Rail */}
            <line
              x1={sx + nx}
              y1={sy + ny}
              x2={ex + nx}
              y2={ey + ny}
              stroke="#5c3317"
              strokeWidth="6.2"
              strokeLinecap="round"
            />
            <line
              x1={sx + nx}
              y1={sy + ny}
              x2={ex + nx}
              y2={ey + ny}
              stroke="#f59e0b"
              strokeWidth="3.4"
              strokeLinecap="round"
            />
          </g>
        );
      })}
    </g>
  );
};
