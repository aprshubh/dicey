import type { Variants } from 'motion/react';
import { EASE_IN, EASE_OUT } from '../tokens.js';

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
