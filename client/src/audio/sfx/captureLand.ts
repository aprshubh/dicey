import { noiseBurst, tone } from '../engine/synth.js';

export const playCaptureLand = () => {
  tone('pieceMove', 220, 0.12, 'sine', 0.085, 0, 105);
  noiseBurst('pieceMove', 0.028, 720, 2.0, 0.045, 0);
};
