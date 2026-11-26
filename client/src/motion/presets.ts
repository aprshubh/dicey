import type { Transition, Variants } from 'motion/react';

/**
 * Shared motion tokens tuned for crisp, restrained, non-bouncy UI feel
 * (inspired by Apple HIG & animations.dev).
 */
export const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];
export const EASE_IN: [number, number, number, number] = [0.4, 0, 1, 1];
export const EASE_DICE_ROLL: [number, number, number, number] = [0.16, 0.88, 0.28, 1];

export const MODAL_ENTER_TRANSITION: Transition = {
  duration: 0.24,
  ease: EASE_OUT,
};

export const MODAL_EXIT_TRANSITION: Transition = {
  duration: 0.16,
  ease: EASE_IN,
};

export const VICTORY_SPRING: Transition = {
  type: 'spring',
  stiffness: 360,
  damping: 26,
  mass: 0.9,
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

export const screenVariants: Variants = {
  hidden: { opacity: 0, y: 6 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.22, ease: EASE_OUT },
  },
};
