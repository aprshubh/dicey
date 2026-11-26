import React, { useEffect, useRef, useState } from 'react';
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
  red: '#ff5c6c',
  green: '#2ec971',
  yellow: '#ffc933',
  blue: '#22a7f2',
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
  const [justLanded, setJustLanded] = useState<boolean>(false);
  const wasRollingRef = useRef<boolean>(false);

  useEffect(() => {
    if (!rolling) {
      if (value !== null) {
        setDisplayFace(value);
      }
      if (wasRollingRef.current) {
        wasRollingRef.current = false;
        setJustLanded(true);
        const settleTimer = window.setTimeout(() => setJustLanded(false), 340);
        return () => window.clearTimeout(settleTimer);
      }
      return;
    }
    wasRollingRef.current = true;
    setJustLanded(false);
    const timer = window.setInterval(() => {
      setDisplayFace((prev) => ((prev + Math.floor(Math.random() * 5)) % 6) + 1);
    }, 85);
    return () => window.clearInterval(timer);
  }, [rolling, value]);

  const face = rolling ? displayFace : (value ?? displayFace);
  const pips = PIP_COORDS[face] ?? PIP_COORDS[6];
  const pipFill = face === 1 || face === 6 ? '#ff5c6c' : '#111114';

  return (
    <button
      type="button"
      className={[
        'dice-tray-btn',
        active ? 'is-active' : '',
        canRoll ? 'can-roll' : '',
        rolling ? 'is-rolling' : '',
        justLanded && value === 6 ? 'is-six' : '',
        justLanded && value !== 6 ? 'is-settled' : '',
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
          <rect
            x="3"
            y="3"
            width="58"
            height="58"
            rx="14"
            fill={value === 6 && !rolling ? '#fff9c4' : '#ffffff'}
            stroke="#111114"
            strokeWidth="3.5"
          />
          {pips.map(([cx, cy], idx) => (
            <circle key={idx} cx={cx} cy={cy} r={face === 1 ? 8 : 5.4} fill={pipFill} />
          ))}
        </svg>
      </span>
    </button>
  );
};
