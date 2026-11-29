import React, { useEffect, useRef, useState } from 'react';
import { motion, useAnimate, useReducedMotion } from 'motion/react';
import {
  DICE_SHADOW_KEYFRAMES,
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
  const prefersReducedMotion = Boolean(useReducedMotion());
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
  const handledPointerDownRef = useRef(false);

  const runTossArc = (variant: number) => {
    if (prefersReducedMotion) return;

    if (sceneScope.current) {
      void animateScene(sceneScope.current, getDiceTossKeyframes(variant), DICE_TOSS_OPTIONS);
    }

    if (shadowScope.current) {
      void animateShadow(shadowScope.current, DICE_SHADOW_KEYFRAMES, DICE_TOSS_OPTIONS);
    }
  };

  useEffect(() => {
    if (rolling && !wasRollingRef.current) {
      wasRollingRef.current = true;
      setIsRollingAnim(true);
      setRollCount((c) => c + 1);

      const variant = spinVariantRef.current++;
      const dirX: 1 | -1 = variant % 2 === 0 ? 1 : -1;
      const dirY: 1 | -1 = variant % 3 === 0 ? -1 : 1;
      const dirZ: 1 | -1 = variant % 2 === 0 ? 1 : -1;
      const extraTurnsX = 2 + (variant % 2);
      const extraTurnsY = 2 + ((variant + 1) % 2);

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
        rolledValueForCycleRef.current = null;
        setAngles({
          x: anglesRef.current.x + dirX * 720,
          y: anglesRef.current.y + dirY * 720,
          z: anglesRef.current.z + dirZ * 360,
        });
      }
      return;
    }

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
      if (!prefersReducedMotion && value === 6 && sceneScope.current) {
        void animateScene(sceneScope.current, DICE_SIX_POP_KEYFRAMES, DICE_SIX_POP_OPTIONS);
      }
      return;
    }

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
            transition={getDiceCubeTransition(isRollingAnim, prefersReducedMotion)}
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
