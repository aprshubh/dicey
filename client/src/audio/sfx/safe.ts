import { tone } from '../engine/synth.js';

export const playSafe = () => {
  tone('pieceMove', 659.25, 0.11, 'sine', 0.064, 0);
  tone('pieceMove', 987.77, 0.18, 'sine', 0.07, 0.052);
  tone('pieceMove', 1318.5, 0.18, 'sine', 0.036, 0.09);
};
