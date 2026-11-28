import { duckMusic } from '../engine/audioContext.js';
import { noiseBurst, tone } from '../engine/synth.js';

export const playCapture = () => {
  duckMusic(0.75, 0.34);
  noiseBurst('pieceMove', 0.065, 1150, 1.25, 0.14, 0);
  tone('pieceMove', 680, 0.14, 'sawtooth', 0.062, 0, 220);
  tone('pieceMove', 560, 0.26, 'triangle', 0.095, 0.028, 135);
};
