import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { EASE_DICE_ROLL, EASE_OUT } from '../motion/index.js';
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

/** Exact cube rotations (rotateX, rotateY) that bring each face to the front. */
const FACE_ANGLES: Record<number, { x: number; y: number }> = {
  1: { x: 0, y: 0 },
  2: { x: 0, y: -90 },
  3: { x: -90, y: 0 },
  4: { x: 90, y: 0 },
  5: { x: 0, y: 90 },
  6: { x: 0, y: 180 },
};

const FACES = [1, 2, 3, 4, 5, 6] as const;

const COLOR_HEX: Record<PlayerColor, string> = {
  red: '#ff5c6c',
  green: '#2ec971',
  yellow: '#ffc933',
  blue: '#22a7f2',
};

function nextSpinAngle(current: number, targetBase: number, extraTurns: number): number {
  const currentMod = ((current % 360) + 360) % 360;
  const targetMod = ((targetBase % 360) + 360) % 360;
  let delta = targetMod - currentMod;
  if (delta <= 0) delta += 360;
  return current + delta + 360 * extraTurns;
}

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
  const initialFace = value ?? 6;
  const [angles, setAngles] = useState<{ x: number; y: number }>(() => FACE_ANGLES[initialFace] ?? FACE_ANGLES[6]);
  const [rollCount, setRollCount] = useState(0);
  const [isRollingAnim, setIsRollingAnim] = useState(false);

  const anglesRef = useRef(angles);
  anglesRef.current = angles;
  const wasRollingRef = useRef(false);
  const rolledValueForCycleRef = useRef<number | null>(null);

  useEffect(() => {
    // 1. Roll just started
    if (rolling && !wasRollingRef.current) {
      wasRollingRef.current = true;
      setIsRollingAnim(true);
      setRollCount((c) => c + 1);

      if (value !== null && FACE_ANGLES[value]) {
        // Target face is already known (offline & opponent rolls): spin straight onto it
        rolledValueForCycleRef.current = value;
        const target = FACE_ANGLES[value];
        setAngles({
          x: nextSpinAngle(anglesRef.current.x, target.x, 1),
          y: nextSpinAngle(anglesRef.current.y, target.y, 1),
        });
      } else {
        // Target face pending network (own online roll): start spinning immediately
        rolledValueForCycleRef.current = null;
        setAngles({
          x: anglesRef.current.x + 360,
          y: anglesRef.current.y + 360,
        });
      }
      return;
    }

    // 2. Target face arrived mid-roll (online response came back while still tumbling)
    if (rolling && value !== null && value !== rolledValueForCycleRef.current && FACE_ANGLES[value]) {
      rolledValueForCycleRef.current = value;
      const target = FACE_ANGLES[value];
      setAngles({
        x: nextSpinAngle(anglesRef.current.x, target.x, 1),
        y: nextSpinAngle(anglesRef.current.y, target.y, 1),
      });
      return;
    }

    // 3. Roll ended
    if (!rolling && wasRollingRef.current) {
      wasRollingRef.current = false;
      setIsRollingAnim(false);
      if (value !== null && value !== rolledValueForCycleRef.current && FACE_ANGLES[value]) {
        rolledValueForCycleRef.current = value;
        const target = FACE_ANGLES[value];
        setAngles({
          x: nextSpinAngle(anglesRef.current.x, target.x, 0),
          y: nextSpinAngle(anglesRef.current.y, target.y, 0),
        });
      }
      return;
    }

    // 4. Idle face sync (e.g., match reset or reconnecting to a room)
    if (!rolling && value !== null && FACE_ANGLES[value]) {
      const target = FACE_ANGLES[value];
      const curXMod = ((anglesRef.current.x % 360) + 360) % 360;
      const curYMod = ((anglesRef.current.y % 360) + 360) % 360;
      const tgtXMod = ((target.x % 360) + 360) % 360;
      const tgtYMod = ((target.y % 360) + 360) % 360;
      if (curXMod !== tgtXMod || curYMod !== tgtYMod) {
        setAngles({
          x: nextSpinAngle(anglesRef.current.x, target.x, 0),
          y: nextSpinAngle(anglesRef.current.y, target.y, 0),
        });
      }
    }
  }, [rolling, value]);

  const isSixLanded = !rolling && value === 6 && rollCount > 0;

  return (
    <button
      type="button"
      className={[
        'dice-tray-btn',
        active ? 'is-active' : '',
        canRoll ? 'can-roll' : '',
        rolling ? 'is-rolling' : '',
        isSixLanded ? 'is-six' : '',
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
      <motion.span
        className="dice-scene"
        aria-hidden="true"
        key={`hop-${rollCount}`}
        animate={
          rollCount === 0
            ? { y: 0, scale: 1 }
            : isRollingAnim
              ? { y: [0, -7, 1, 0], scale: [1, 1.08, 0.96, 1] }
              : isSixLanded
                ? { y: 0, scale: [1, 1.1, 1] }
                : { y: 0, scale: 1 }
        }
        transition={
          isRollingAnim
            ? { duration: 0.54, ease: EASE_OUT }
            : { duration: 0.26, ease: EASE_OUT }
        }
      >
        <motion.span
          className="dice-cube-3d"
          initial={false}
          animate={{ rotateX: angles.x, rotateY: angles.y }}
          transition={{
            duration: isRollingAnim ? 0.52 : 0.24,
            ease: EASE_DICE_ROLL,
          }}
        >
          {FACES.map((face) => {
            const pips = PIP_COORDS[face];
            const pipFill = face === 1 || face === 6 ? '#ff5c6c' : '#111114';
            const highlightSix = face === 6 && isSixLanded;
            return (
              <span key={face} className={`dice-face dice-face-${face}`}>
                <svg viewBox="0 0 64 64" className="dice-svg">
                  <rect
                    x="3"
                    y="3"
                    width="58"
                    height="58"
                    rx="13"
                    fill={highlightSix ? '#fff9c4' : '#ffffff'}
                    stroke="#111114"
                    strokeWidth="4"
                  />
                  {pips.map(([cx, cy], idx) => (
                    <circle key={idx} cx={cx} cy={cy} r={face === 1 ? 8 : 5.4} fill={pipFill} />
                  ))}
                </svg>
              </span>
            );
          })}
        </motion.span>
      </motion.span>
    </button>
  );
};
