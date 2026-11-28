import type { Variants } from 'motion/react';
import { VICTORY_SPRING } from '../tokens.js';
import { MODAL_EXIT_TRANSITION } from './modalCard.js';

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
