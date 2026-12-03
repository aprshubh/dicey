import React, { useEffect, useRef, useState } from 'react';
import { animate, motion, useAnimate, useMotionValue, useReducedMotion, type Transition } from 'motion/react';
import {
  DICE_SHADOW_KEYFRAMES,
  DICE_ROLL_DURATION,
  DICE_SIX_POP_KEYFRAMES,
  DICE_SIX_POP_OPTIONS,
  DICE_TOSS_OPTIONS,
  getDiceCubeTransition,
  getDiceTossKeyframes,
} from '../../animations/index.js';
import { COLOR_HEX } from '../../constants/colors.js';
import type { PlayerColor } from '../../types.js';
import {
  FACES,
  FACE_ANGLES,
  PIP_COORDS,
  nextSpinAngle,
  type CubeAngles,
} from './dice.constants.js';

export interface Dice3DProps {
  value: number | null;
  rolling: boolean;
  landingMs?: number | null;
  canRoll: boolean;
  active: boolean;
  color: PlayerColor;
  onRoll: () => void;
}

export const Dice3D: React.FC<Dice3DProps> = ({
  value,
  rolling,
  landingMs,
  canRoll,
  active,
  color,
  onRoll,
}) => {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const initialFace = value ?? 6;
  const initial = FACE_ANGLES[initialFace] ?? FACE_ANGLES[6];
  const [rollCount, setRollCount] = useState(0);
  const rotateX = useMotionValue(initial.x);
  const rotateY = useMotionValue(initial.y);
  const rotateZ = useMotionValue(0);

  const [sceneScope, animateScene] = useAnimate();
  const [shadowScope, animateShadow] = useAnimate();

  const wasRollingRef = useRef(false);
  const rolledValueForCycleRef = useRef<number | null>(null);
  const awaitingResultRef = useRef(false);
  const spinVariantRef = useRef(0);
  const handledPointerDownRef = useRef(false);

  const runTossArc = (variant: number, duration = DICE_ROLL_DURATION) => {
    if (prefersReducedMotion) return;
    const timing = { ...DICE_TOSS_OPTIONS, duration };

    if (sceneScope.current) {
      void animateScene(sceneScope.current, getDiceTossKeyframes(variant), timing);
    }

    if (shadowScope.current) {
      void animateShadow(shadowScope.current, DICE_SHADOW_KEYFRAMES, timing);
    }
  };

  useEffect(() => {
    const current = { x: rotateX.get(), y: rotateY.get(), z: rotateZ.get() };
    const target = FACE_ANGLES[value ?? 6] ?? FACE_ANGLES[6];
    const spinTo = (angles: CubeAngles, timing: Transition) => {
      void animate(rotateX, angles.x, timing);
      void animate(rotateY, angles.y, timing);
      void animate(rotateZ, angles.z, timing);
    };
    const turnTo = (extraX: number, extraY: number, dirX: 1 | -1, dirY: 1 | -1, dirZ: 1 | -1) => ({
      x: nextSpinAngle(current.x, target.x, extraX, dirX),
      y: nextSpinAngle(current.y, target.y, extraY, dirY),
      z: nextSpinAngle(current.z, 0, 0, dirZ),
    });
    const rollTiming = getDiceCubeTransition(true, prefersReducedMotion);
    const idleTiming = getDiceCubeTransition(false, prefersReducedMotion);
    const landingTiming = typeof landingMs === 'number'
      ? { ...rollTiming, duration: landingMs / 1000 }
      : rollTiming;

    if (prefersReducedMotion) {
      rotateX.jump(target.x);
      rotateY.jump(target.y);
      rotateZ.jump(0);
      if (rolling && !wasRollingRef.current) setRollCount((count) => count + 1);
      wasRollingRef.current = rolling;
      return;
    }

    if (rolling && !wasRollingRef.current) {
      wasRollingRef.current = true;
      setRollCount((c) => c + 1);
      const variant = spinVariantRef.current++;
      const dirX: 1 | -1 = variant % 2 === 0 ? 1 : -1;
      const dirY: 1 | -1 = variant % 3 === 0 ? -1 : 1;
      const dirZ: 1 | -1 = variant % 2 === 0 ? 1 : -1;
      const extraTurnsX = 2 + (variant % 2);
      const extraTurnsY = 2 + ((variant + 1) % 2);

      runTossArc(variant, typeof landingMs === 'number' ? landingMs / 1000 : undefined);

      if (landingMs === null) {
        awaitingResultRef.current = true;
        rolledValueForCycleRef.current = null;
        spinTo({ x: current.x + 720, y: current.y - 720, z: current.z + 360 },
          { duration: DICE_ROLL_DURATION, ease: 'linear', repeat: Infinity });
        return;
      }
      rolledValueForCycleRef.current = value;
      spinTo(turnTo(extraTurnsX, extraTurnsY, dirX, dirY, dirZ), landingTiming);
      return;
    }

    if (rolling && awaitingResultRef.current && typeof landingMs === 'number' &&
        value !== null && FACE_ANGLES[value]) {
      awaitingResultRef.current = false;
      rolledValueForCycleRef.current = value;
      spinTo(turnTo(0, 0, 1, -1, 1), landingTiming);
      return;
    }

    if (
      rolling &&
      !awaitingResultRef.current &&
      value !== null &&
      value !== rolledValueForCycleRef.current &&
      FACE_ANGLES[value]
    ) {
      rolledValueForCycleRef.current = value;
      spinTo(turnTo(1, 1, 1, 1, 1), rollTiming);
      return;
    }

    if (!rolling && wasRollingRef.current) {
      wasRollingRef.current = false;
      const failed = awaitingResultRef.current;
      awaitingResultRef.current = false;
      if (failed || value !== rolledValueForCycleRef.current) {
        rolledValueForCycleRef.current = value;
        spinTo(turnTo(0, 0, 1, failed ? -1 : 1, 1), idleTiming);
      }
      if (!failed && !prefersReducedMotion && value === 6 && sceneScope.current) {
        void animateScene(sceneScope.current, DICE_SIX_POP_KEYFRAMES, DICE_SIX_POP_OPTIONS);
      }
      return;
    }

    if (!rolling && value !== null && FACE_ANGLES[value]) {
      const curXMod = ((current.x % 360) + 360) % 360;
      const curYMod = ((current.y % 360) + 360) % 360;
      const curZMod = ((current.z % 360) + 360) % 360;
      const tgtXMod = ((target.x % 360) + 360) % 360;
      const tgtYMod = ((target.y % 360) + 360) % 360;
      if (curXMod !== tgtXMod || curYMod !== tgtYMod || curZMod !== 0) {
        spinTo(turnTo(0, 0, 1, 1, 1), idleTiming);
      }
    }
  }, [rolling, value, landingMs, prefersReducedMotion]);

  useEffect(() => () => {
    rotateX.stop();
    rotateY.stop();
    rotateZ.stop();
  }, [rotateX, rotateY, rotateZ]);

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
      onPointerDown={(e) => {
        if (!canRoll) return;
        if (!e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
        e.preventDefault();
        handledPointerDownRef.current = true;
        onRoll();
      }}
      onClick={() => {
        if (handledPointerDownRef.current) {
          handledPointerDownRef.current = false;
          return;
        }
        if (canRoll) onRoll();
      }}
      disabled={!canRoll}
      aria-label={
        canRoll ? 'Roll dice' : value ? `Dice showing ${value}` : 'Waiting for turn'
      }
    >
      <span ref={shadowScope} className="dice-shadow" aria-hidden="true" />
      <span className="dice-ready-wrap" aria-hidden="true">
        <span ref={sceneScope} className="dice-scene">
          <motion.span
            className="dice-cube-3d"
            style={{ rotateX, rotateY, rotateZ }}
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
