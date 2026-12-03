import type { Transition, Variants } from 'motion/react';

/**
 * Shared motion easing curves & springs tuned for a fluid, cushioned, zero-jitter UI feel.
 */
export const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];
export const EASE_IN: [number, number, number, number] = [0.4, 0, 1, 1];
export const EASE_IN_OUT: [number, number, number, number] = [0.42, 0, 0.22, 1];
export const EASE_DICE_ROLL: [number, number, number, number] = [0.28, 0.06, 0.18, 1];

/** Smooth C1 cubic ease-in-out on [0, 1]. */
export const easeInOutCubic = (t: number): number =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

/** Gentle sinusoidal ease-in-out on [0, 1]. */
export const easeInOutSine = (t: number): number => 0.5 - 0.5 * Math.cos(Math.PI * t);

/**
 * Monotonic C1 cubic Hermite interpolation on [0, 1] with endpoint velocities v0 and v1.
 * Used for multi-tile pawn hops so step 0 launches from zero velocity (zero touch jitter),
 * middle steps keep smooth forward momentum without harsh stops, and the final step
 * cushions smoothly to rest.
 */
export const hermiteStep = (u: number, v0: number, v1: number): number => {
  const u2 = u * u;
  const u3 = u2 * u;
  return (v0 + v1 - 2) * u3 + (3 - 2 * v0 - v1) * u2 + v0 * u;
};

export const VICTORY_SPRING: Transition = {
  type: 'spring',
  stiffness: 320,
  damping: 28,
  mass: 0.9,
};

/** Snappy decelerating enter curve for responsive UI reveals. */
export const MODAL_ENTER_TRANSITION: Transition = {
  duration: 0.24,
  ease: EASE_OUT,
};

/** Crisp, slightly faster exit curve so dismissal never feels sluggish. */
export const MODAL_EXIT_TRANSITION: Transition = {
  duration: 0.17,
  ease: EASE_IN_OUT,
};

export const backdropVariants: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { duration: 0.22, ease: EASE_OUT },
  },
  exit: {
    opacity: 0,
    transition: { duration: 0.16, ease: EASE_IN_OUT },
  },
};

export const bannerVariants: Variants = {
  hidden: { opacity: 0, y: 8, scale: 0.96 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: 0.22, ease: EASE_OUT },
  },
  exit: {
    opacity: 0,
    y: -6,
    scale: 0.97,
    transition: { duration: 0.16, ease: EASE_IN_OUT },
  },
};

export const toastVariants: Variants = {
  hidden: { opacity: 0, y: -14, scale: 0.97 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: 0.24, ease: EASE_OUT },
  },
  exit: {
    opacity: 0,
    y: -10,
    scale: 0.97,
    transition: { duration: 0.16, ease: EASE_IN_OUT },
  },
};

export const inlineDrawerVariants: Variants = {
  hidden: { opacity: 0, height: 0, y: -4 },
  visible: {
    opacity: 1,
    height: 'auto',
    y: 0,
    transition: { duration: 0.22, ease: EASE_OUT },
  },
  exit: {
    opacity: 0,
    height: 0,
    y: -4,
    transition: { duration: 0.16, ease: EASE_IN_OUT },
  },
};

export const createChatBubbleVariants = (rowPosition: 'top' | 'bottom'): Variants => ({
  hidden: {
    opacity: 0,
    y: rowPosition === 'top' ? -5 : 5,
    scale: 0.94,
  },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: 0.22, ease: EASE_OUT },
  },
  exit: {
    opacity: 0,
    y: rowPosition === 'top' ? -4 : 4,
    scale: 0.96,
    transition: { duration: 0.15, ease: EASE_IN_OUT },
  },
});

export const chatDrawerVariants: Variants = {
  hidden: { opacity: 0, y: 24, scale: 0.98 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: 0.25, ease: EASE_OUT },
  },
  exit: {
    opacity: 0,
    y: 18,
    scale: 0.98,
    transition: { duration: 0.17, ease: EASE_IN_OUT },
  },
};

export const modalCardVariants: Variants = {
  hidden: { opacity: 0, y: 14, scale: 0.965 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: MODAL_ENTER_TRANSITION,
  },
  exit: {
    opacity: 0,
    y: 8,
    scale: 0.97,
    transition: MODAL_EXIT_TRANSITION,
  },
};

export const victoryCardVariants: Variants = {
  hidden: { opacity: 0, y: 14, scale: 0.94 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: VICTORY_SPRING,
  },
  exit: {
    opacity: 0,
    y: 8,
    scale: 0.96,
    transition: MODAL_EXIT_TRANSITION,
  },
};

export const DICE_ROLL_DURATION = 0.86;
export const DICE_SETTLE_MS = DICE_ROLL_DURATION * 1000;
export const DICE_MIN_LANDING_MS = 180;
export const diceLandingMs = (elapsedMs: number) =>
  Math.max(DICE_MIN_LANDING_MS, DICE_SETTLE_MS - elapsedMs);
export const DICE_HOP_TIMES = [0, 0.36, 0.72, 0.88, 1];
export const DICE_HOP_EASINGS = ['easeOut', 'easeIn', 'easeOut', 'easeInOut'] as const;

export const getDiceTossKeyframes = (variant: number) => {
  const sway = variant % 2 === 0 ? 2.2 : -2.2;
  return {
    y: [0, -15, 1.2, -2.2, 0],
    x: [0, sway, -sway * 0.45, 0, 0],
    scale: [1, 1.16, 0.96, 1.02, 1],
  };
};

export const DICE_TOSS_OPTIONS = {
  duration: DICE_ROLL_DURATION,
  times: DICE_HOP_TIMES,
  ease: [...DICE_HOP_EASINGS],
};

export const DICE_SHADOW_KEYFRAMES = {
  scale: [1, 0.62, 1.08, 0.92, 1],
  opacity: [0.46, 0.14, 0.52, 0.38, 0.46],
};

export const DICE_SIX_POP_KEYFRAMES = {
  scale: [1, 1.1, 1],
};

export const DICE_SIX_POP_OPTIONS = {
  duration: 0.26,
  ease: EASE_IN_OUT,
};

export const getDiceCubeTransition = (isRollingAnim: boolean, prefersReducedMotion: boolean) =>
  prefersReducedMotion
    ? { duration: 0 }
    : {
        duration: isRollingAnim ? DICE_ROLL_DURATION : 0.24,
        ease: isRollingAnim ? EASE_DICE_ROLL : EASE_IN_OUT,
      };
