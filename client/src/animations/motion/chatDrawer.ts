import type { Variants } from 'motion/react';
import { EASE_IN, EASE_OUT } from '../tokens.js';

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
