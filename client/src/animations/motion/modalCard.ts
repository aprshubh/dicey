import type { Transition, Variants } from 'motion/react';
import { EASE_IN, EASE_OUT } from '../tokens.js';

export const MODAL_ENTER_TRANSITION: Transition = {
  duration: 0.24,
  ease: EASE_OUT,
};

export const MODAL_EXIT_TRANSITION: Transition = {
  duration: 0.16,
  ease: EASE_IN,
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
