import type { Transition } from 'motion/react';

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
