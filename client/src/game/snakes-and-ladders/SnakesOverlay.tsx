import React from 'react';
import { SNL_SNAKES } from './snl.constants.js';
import { evalCubicBezier, getSnakeCurve } from './snl.coordinates.js';

/**
 * Renders stylized S-curved SVG snakes from head (high square) to tail (low square).
 */
export const SnakesOverlay: React.FC = () => {
  return (
    <g className="snl-snakes" pointerEvents="none" filter="url(#snl-overlay-shadow)">
      {SNL_SNAKES.map((snake) => {
        const { p0, c1, c2, p3 } = getSnakeCurve(snake.from, snake.to, snake.curveSign);
        const pathD = `M ${p0.x} ${p0.y} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${p3.x} ${p3.y}`;

        // Head orientation faces away from body (opposite of initial tangent)
        const headAngleDeg = (Math.atan2(p0.y - c1.y, p0.x - c1.x) * 180) / Math.PI;

        // Sample dorsal spots along the curve
        const spots = [0.18, 0.34, 0.5, 0.66, 0.8].map((t) => evalCubicBezier(p0, c1, c2, p3, t));

        return (
          <g key={`snake-${snake.from}-${snake.to}`} opacity="0.93">
            {/* Dark outline */}
            <path
              d={pathD}
              fill="none"
              stroke="#111114"
              strokeWidth="12.5"
              strokeLinecap="round"
            />
            {/* Main colorful body */}
            <path
              d={pathD}
              fill="none"
              stroke={snake.bodyColor}
              strokeWidth="9.2"
              strokeLinecap="round"
            />
            {/* Lighter belly highlight */}
            <path
              d={pathD}
              fill="none"
              stroke={snake.bellyColor}
              strokeWidth="3.2"
              strokeDasharray="6 10"
              strokeLinecap="round"
              opacity="0.72"
            />

            {/* Dorsal spots */}
            {spots.map((pt, idx) => (
              <circle
                key={idx}
                cx={pt.x}
                cy={pt.y}
                r={idx === spots.length - 1 ? 2.1 : 2.8}
                fill={snake.spotColor}
                opacity="0.75"
              />
            ))}

            {/* Tail tip */}
            <circle cx={p3.x} cy={p3.y} r="3.4" fill={snake.bodyColor} stroke="#111114" strokeWidth="1.4" />

            {/* Snake head with eyes and forked tongue */}
            <g transform={`translate(${p0.x}, ${p0.y}) rotate(${headAngleDeg})`}>
              {/* Forked red tongue */}
              <path
                d="M 10 0 L 17 0 M 17 0 L 20 -2.6 M 17 0 L 20 2.6"
                fill="none"
                stroke="#ef4444"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
              {/* Head oval */}
              <ellipse
                cx="1"
                cy="0"
                rx="10.5"
                ry="8.2"
                fill={snake.bodyColor}
                stroke="#111114"
                strokeWidth="1.8"
              />
              {/* Eyes */}
              <circle cx="4.5" cy="-3.4" r="2.3" fill="#ffffff" stroke="#111114" strokeWidth="0.9" />
              <circle cx="5.2" cy="-3.4" r="1.1" fill="#111114" />
              <circle cx="4.5" cy="3.4" r="2.3" fill="#ffffff" stroke="#111114" strokeWidth="0.9" />
              <circle cx="5.2" cy="3.4" r="1.1" fill="#111114" />
            </g>
          </g>
        );
      })}
    </g>
  );
};
