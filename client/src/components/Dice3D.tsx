import React, { useEffect, useState } from 'react';
import type { PlayerColor } from '../types.js';

const PIP_COORDS: Record<number, Array<[number, number]>> = {
  1: [[32, 32]],
  2: [
    [18, 18],
    [46, 46],
  ],
  3: [
    [18, 18],
    [32, 32],
    [46, 46],
  ],
  4: [
    [18, 18],
    [46, 18],
    [18, 46],
    [46, 46],
  ],
  5: [
    [18, 18],
    [46, 18],
    [32, 32],
    [18, 46],
    [46, 46],
  ],
  6: [
    [18, 16],
    [46, 16],
    [18, 32],
    [46, 32],
    [18, 48],
    [46, 48],
  ],
};

const COLOR_HEX: Record<PlayerColor, string> = {
  red: '#e63946',
  green: '#16a34a',
  yellow: '#d99a00',
  blue: '#2563eb',
};

interface Dice3DProps {
  value: number | null;
  rolling: boolean;
  canRoll: boolean;
  active: boolean;
  color: PlayerColor;
  onRoll: () => void;
}

export const Dice3D: React.FC<Dice3DProps> = ({
  value,
  rolling,
  canRoll,
  active,
  color,
  onRoll,
}) => {
  const [displayFace, setDisplayFace] = useState<number>(value ?? 6);

  useEffect(() => {
    if (!rolling) {
      if (value !== null) {
        setDisplayFace(value);
      }
      return;
    }
    const timer = window.setInterval(() => {
      setDisplayFace((prev) => ((prev + Math.floor(Math.random() * 5)) % 6) + 1);
    }, 65);
    return () => window.clearInterval(timer);
  }, [rolling, value]);

  const face = rolling ? displayFace : (value ?? displayFace);
  const pips = PIP_COORDS[face] ?? PIP_COORDS[6];
  const pipFill = face === 1 || face === 6 ? '#dc2626' : '#1e293b';

  return (
    <button
      type="button"
      className={[
        'dice-tray-btn',
        active ? 'is-active' : '',
        canRoll ? 'can-roll' : '',
        rolling ? 'is-rolling' : '',
        value === 6 && !rolling ? 'is-six' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      style={{ '--dice-accent': COLOR_HEX[color] } as React.CSSProperties}
      onClick={() => canRoll && onRoll()}
      disabled={!canRoll}
      aria-label={
        canRoll
          ? 'Roll dice'
          : value
            ? `Dice showing ${value}`
            : 'Waiting for turn'
      }
    >
      <span className="dice-cube" aria-hidden="true">
        <svg viewBox="0 0 64 64" className="dice-svg">
          <defs>
            <linearGradient id={`die-bg-${color}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="65%" stopColor="#f4f6fb" />
              <stop offset="100%" stopColor="#dde3f0" />
            </linearGradient>
          </defs>
          <rect
            x="3"
            y="3"
            width="58"
            height="58"
            rx="14"
            fill={`url(#die-bg-${color})`}
            stroke={value === 6 && !rolling ? '#f5b82e' : '#cbd5e1'}
            strokeWidth={value === 6 && !rolling ? '3' : '2'}
          />
          <rect
            x="6.5"
            y="6.5"
            width="51"
            height="51"
            rx="11"
            fill="none"
            stroke="#ffffff"
            strokeWidth="1.5"
            opacity="0.85"
          />
          {pips.map(([cx, cy], idx) => (
            <g key={idx}>
              <circle cx={cx} cy={cy + 0.8} r={face === 1 ? 8 : 5.4} fill="#00000022" />
              <circle cx={cx} cy={cy} r={face === 1 ? 7.6 : 5.2} fill={pipFill} />
              <circle cx={cx - 1.4} cy={cy - 1.4} r={face === 1 ? 2 : 1.3} fill="#ffffff66" />
            </g>
          ))}
        </svg>
      </span>
    </button>
  );
};
