import { EASE_DICE_ROLL, EASE_OUT } from '../tokens.js';

export const DICE_ROLL_DURATION = 1.25;
export const DICE_HOP_TIMES = [0, 0.26, 0.5, 0.72, 0.86, 1];

export const getDiceTossKeyframes = (variant: number) => {
  const jitter = variant % 2 === 0 ? 3 : -3;
  return {
    y: [0, -20, -14, 2, -5, 0],
    x: [0, jitter, -jitter * 0.6, jitter * 0.25, 0, 0],
    scale: [1, 1.26, 1.18, 0.92, 1.05, 1],
  };
};

export const DICE_TOSS_OPTIONS = {
  duration: DICE_ROLL_DURATION,
  times: DICE_HOP_TIMES,
  ease: 'easeInOut' as const,
};

export const DICE_SHADOW_KEYFRAMES = {
  scale: [1, 0.52, 0.62, 1.12, 0.84, 1],
  opacity: [0.24, 0.08, 0.1, 0.36, 0.16, 0.24],
};

export const DICE_SIX_POP_KEYFRAMES = {
  scale: [1, 1.14, 1],
};

export const DICE_SIX_POP_OPTIONS = {
  duration: 0.28,
  ease: EASE_OUT,
};

export const getDiceCubeTransition = (isRollingAnim: boolean, prefersReducedMotion: boolean) =>
  prefersReducedMotion
    ? { duration: 0.12, ease: EASE_OUT }
    : {
        duration: isRollingAnim ? DICE_ROLL_DURATION : 0.24,
        ease: EASE_DICE_ROLL,
      };
