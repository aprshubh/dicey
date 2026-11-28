import type { Variants } from 'motion/react';
import { EASE_IN, EASE_OUT } from '../tokens.js';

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
