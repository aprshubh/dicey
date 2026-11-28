import React, { useEffect, useRef, useState } from 'react';
import { motion, useAnimate, useReducedMotion } from 'motion/react';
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

/** Exact cube rotations (rotateX, rotateY) that bring each face cleanly upright to the front. */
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

/**
 * Computes the next cumulative rotation angle that spins `extraTurns` full revolutions
 * in `dir` (+1 or -1) and lands mathematically exact on `targetBase (mod 360)`.
 */
function nextSpinAngle(
  current: number,
  targetBase: number,
  extraTurns: number,
  dir: 1 | -1 = 1,
): number {
  const currentMod = ((current % 360) + 360) % 360;
  const targetMod = ((targetBase % 360) + 360) % 360;
  let delta = targetMod - currentMod;
  if (dir === 1) {
    if (delta <= 0) delta += 360;
    return current + delta + 360 * extraTurns;
  }
  if (delta >= 0) delta -= 360;
  return current + delta - 360 * extraTurns;
}

interface CubeAngles {
  x: number;
  y: number;
  z: number;
}

interface Dice3DProps {
  value: number | null;
  rolling: boolean;
  canRoll: boolean;
  active: boolean;
  color: PlayerColor;
  onRoll: () => void;
}

const ROLL_DURATION = 0.82;
const HOP_TIMES = [0, 0.26, 0.5, 0.72, 0.86, 1];

export const Dice3D: React.FC<Dice3DProps> = ({
  value,
  rolling,
  canRoll,
  active,
  color,
  onRoll,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const initialFace = value ?? 6;
  const [angles, setAngles] = useState<CubeAngles>(() => {
    const base = FACE_ANGLES[initialFace] ?? FACE_ANGLES[6];
    return { x: base.x, y: base.y, z: 0 };
  });
  const [rollCount, setRollCount] = useState(0);
  const [isRollingAnim, setIsRollingAnim] = useState(false);

  const [sceneScope, animateScene] = useAnimate();
  const [shadowScope, animateShadow] = useAnimate();

  const anglesRef = useRef<CubeAngles>(angles);
  anglesRef.current = angles;
  const wasRollingRef = useRef(false);
  const rolledValueForCycleRef = useRef<number | null>(null);
  const spinVariantRef = useRef(0);

  const runTossArc = (variant: number) => {
    if (prefersReducedMotion) return;
    const jitter = variant % 2 === 0 ? 3 : -3;

    if (sceneScope.current) {
      void animateScene(
        sceneScope.current,
        {
          y: [0, -20, -14, 2, -5, 0],
          x: [0, jitter, -jitter * 0.6, jitter * 0.25, 0, 0],
          scale: [1, 1.26, 1.18, 0.92, 1.05, 1],
        },
        {
          duration: ROLL_DURATION,
          times: HOP_TIMES,
          ease: 'easeInOut',
        },
      );
    }

    if (shadowScope.current) {
      void animateShadow(
        shadowScope.current,
        {
          scale: [1, 0.52, 0.62, 1.12, 0.84, 1],
          opacity: [0.24, 0.08, 0.1, 0.36, 0.16, 0.24],
        },
        {
          duration: ROLL_DURATION,
          times: HOP_TIMES,
          ease: 'easeInOut',
        },
      );
    }
  };

  useEffect(() => {
    // 1. Roll just started
    if (rolling && !wasRollingRef.current) {
      wasRollingRef.current = true;
      setIsRollingAnim(true);
      setRollCount((c) => c + 1);

      const variant = spinVariantRef.current++;
      // Vary spin directions & turns each roll so every toss feels organic
      const dirX: 1 | -1 = variant % 2 === 0 ? 1 : -1;
      const dirY: 1 | -1 = variant % 3 === 0 ? -1 : 1;
      const dirZ: 1 | -1 = variant % 2 === 0 ? 1 : -1;
      const extraTurnsX = 2 + (variant % 2); // 2 or 3 full turns
      const extraTurnsY = 2 + ((variant + 1) % 2); // 3 or 2 full turns

      runTossArc(variant);

      if (value !== null && FACE_ANGLES[value]) {
        rolledValueForCycleRef.current = value;
        const target = FACE_ANGLES[value];
        setAngles({
          x: nextSpinAngle(anglesRef.current.x, target.x, extraTurnsX, dirX),
          y: nextSpinAngle(anglesRef.current.y, target.y, extraTurnsY, dirY),
          z: nextSpinAngle(anglesRef.current.z, 0, 0, dirZ),
        });
      } else {
        // Target face pending network (own online roll): tumble immediately
        rolledValueForCycleRef.current = null;
        setAngles({
          x: anglesRef.current.x + dirX * 720,
          y: anglesRef.current.y + dirY * 720,
          z: anglesRef.current.z + dirZ * 360,
        });
      }
      return;
    }

    // 2. Target face arrived mid-roll (online response came back while still tumbling)
    if (
      rolling &&
      value !== null &&
      value !== rolledValueForCycleRef.current &&
      FACE_ANGLES[value]
    ) {
      rolledValueForCycleRef.current = value;
      const target = FACE_ANGLES[value];
      setAngles({
        x: nextSpinAngle(anglesRef.current.x, target.x, 1, 1),
        y: nextSpinAngle(anglesRef.current.y, target.y, 1, 1),
        z: nextSpinAngle(anglesRef.current.z, 0, 0, 1),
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
          x: nextSpinAngle(anglesRef.current.x, target.x, 0, 1),
          y: nextSpinAngle(anglesRef.current.y, target.y, 0, 1),
          z: nextSpinAngle(anglesRef.current.z, 0, 0, 1),
        });
      }
      // Subtle celebratory pop when landing on a 6
      if (!prefersReducedMotion && value === 6 && sceneScope.current) {
        void animateScene(
          sceneScope.current,
          { scale: [1, 1.14, 1] },
          { duration: 0.28, ease: EASE_OUT },
        );
      }
      return;
    }

    // 4. Idle face sync (e.g., match reset or reconnecting to a room)
    if (!rolling && value !== null && FACE_ANGLES[value]) {
      const target = FACE_ANGLES[value];
      const curXMod = ((anglesRef.current.x % 360) + 360) % 360;
      const curYMod = ((anglesRef.current.y % 360) + 360) % 360;
      const curZMod = ((anglesRef.current.z % 360) + 360) % 360;
      const tgtXMod = ((target.x % 360) + 360) % 360;
      const tgtYMod = ((target.y % 360) + 360) % 360;
      if (curXMod !== tgtXMod || curYMod !== tgtYMod || curZMod !== 0) {
        setAngles({
          x: nextSpinAngle(anglesRef.current.x, target.x, 0, 1),
          y: nextSpinAngle(anglesRef.current.y, target.y, 0, 1),
          z: nextSpinAngle(anglesRef.current.z, 0, 0, 1),
        });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
      <span ref={shadowScope} className="dice-shadow" aria-hidden="true" />
      <span className="dice-ready-wrap" aria-hidden="true">
        <span ref={sceneScope} className="dice-scene">
          <motion.span
            className="dice-cube-3d"
            initial={false}
            animate={
              prefersReducedMotion
                ? {
                    rotateX: FACE_ANGLES[value ?? 6]?.x ?? 0,
                    rotateY: FACE_ANGLES[value ?? 6]?.y ?? 180,
                    rotateZ: 0,
                  }
                : {
                    rotateX: angles.x,
                    rotateY: angles.y,
                    rotateZ: angles.z,
                  }
            }
            transition={
              prefersReducedMotion
                ? { duration: 0.12, ease: EASE_OUT }
                : {
                    duration: isRollingAnim ? ROLL_DURATION : 0.24,
                    ease: EASE_DICE_ROLL,
                  }
            }
          >
            {FACES.map((face) => {
              const pips = PIP_COORDS[face];
              const pipFill = face === 1 || face === 6 ? '#ff4458' : '#141418';
              const highlightSix = face === 6 && isSixLanded;
              return (
                <span
                  key={face}
                  className={`dice-face dice-face-${face}${highlightSix ? ' is-six-face' : ''}`}
                >
                  <svg viewBox="0 0 64 64" className="dice-svg">
                    {pips.map(([cx, cy], idx) => (
                      <g key={idx}>
                        <circle
                          cx={cx}
                          cy={cy + 0.8}
                          r={face === 1 ? 8.2 : 5.5}
                          fill="rgba(255,255,255,0.65)"
                        />
                        <circle
                          cx={cx}
                          cy={cy}
                          r={face === 1 ? 8 : 5.3}
                          fill={pipFill}
                        />
                      </g>
                    ))}
                  </svg>
                </span>
              );
            })}
          </motion.span>
        </span>
      </span>
    </button>
  );
};
