import { noiseBurst, tone } from '../engine/synth.js';

const HOP_SCALE = [392.0, 440.0, 493.88, 587.33, 659.25, 783.99, 880.0];

export const playStep = (stepIndex = 0) => {
  const freq = HOP_SCALE[Math.min(stepIndex, HOP_SCALE.length - 1)];
  tone('pieceMove', freq * 1.12, 0.058, 'sine', 0.078, 0, freq * 0.96);
  tone('pieceMove', freq * 2, 0.026, 'triangle', 0.024, 0);
  noiseBurst('pieceMove', 0.014, 1750, 2.8, 0.028, 0);
};
