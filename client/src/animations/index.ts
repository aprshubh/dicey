import type { Transition, Variants } from 'motion/react';

/**
 * Shared motion easing curves & springs tuned for a crisp, restrained, non-bouncy UI feel.
 */
export const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];
export const EASE_IN: [number, number, number, number] = [0.4, 0, 1, 1];
export const EASE_DICE_ROLL: [number, number, number, number] = [0.16, 0.88, 0.28, 1];

export const VICTORY_SPRING: Transition = {
  type: 'spring',
  stiffness: 360,
  damping: 26,
  mass: 0.9,
};

export const MODAL_ENTER_TRANSITION: Transition = {
  duration: 0.24,
  ease: EASE_OUT,
};

export const MODAL_EXIT_TRANSITION: Transition = {
  duration: 0.16,
  ease: EASE_IN,
};

export const backdropVariants: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { duration: 0.2, ease: 'easeOut' },
  },
  exit: {
    opacity: 0,
    transition: { duration: 0.16, ease: 'easeIn' },
  },
};

export const bannerVariants: Variants = {
  hidden: { opacity: 0, y: 10, scale: 0.92 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: 0.22, ease: EASE_OUT },
  },
  exit: {
    opacity: 0,
    y: -8,
    scale: 0.95,
    transition: { duration: 0.16, ease: EASE_IN },
  },
};

export const createChatBubbleVariants = (rowPosition: 'top' | 'bottom'): Variants => ({
  hidden: {
    opacity: 0,
    y: rowPosition === 'top' ? -6 : 6,
    scale: 0.92,
  },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: 0.2, ease: EASE_OUT },
  },
  exit: {
    opacity: 0,
    y: rowPosition === 'top' ? -4 : 4,
    scale: 0.94,
    transition: { duration: 0.14, ease: EASE_IN },
  },
});

export const chatDrawerVariants: Variants = {
  hidden: { opacity: 0, y: 20, scale: 0.98 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: 0.2, ease: EASE_OUT },
  },
  exit: {
    opacity: 0,
    y: 14,
    scale: 0.98,
    transition: { duration: 0.14, ease: EASE_IN },
  },
};

export const modalCardVariants: Variants = {
  hidden: { opacity: 0, y: 12, scale: 0.96 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: MODAL_ENTER_TRANSITION,
  },
  exit: {
    opacity: 0,
    y: 8,
    scale: 0.96,
    transition: MODAL_EXIT_TRANSITION,
  },
};

export const victoryCardVariants: Variants = {
  hidden: { opacity: 0, y: 16, scale: 0.92 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: VICTORY_SPRING,
  },
  exit: {
    opacity: 0,
    y: 10,
    scale: 0.95,
    transition: MODAL_EXIT_TRANSITION,
  },
};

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
