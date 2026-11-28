import { duckMusic } from '../engine/audioContext.js';
import { noiseBurst, tone } from '../engine/synth.js';

const WIN_MELODY = [
  { n: 523.25, d: 0, len: 0.13 },
  { n: 659.25, d: 0.1, len: 0.13 },
  { n: 783.99, d: 0.2, len: 0.14 },
  { n: 1046.5, d: 0.31, len: 0.18 },
  { n: 783.99, d: 0.48, len: 0.12 },
  { n: 1046.5, d: 0.59, len: 0.58 },
];

export const playWin = () => {
  duckMusic(1.5, 0.25);
  WIN_MELODY.forEach(({ n, d, len }) => {
    tone('pieceMove', n, len, 'triangle', 0.09, d);
    tone('pieceMove', n * 0.5, len, 'sine', 0.044, d);
    tone('pieceMove', n * 2, len * 0.7, 'sine', 0.026, d);
  });
  // Final shimmering royal C-major chord
  tone('pieceMove', 659.25, 0.55, 'sine', 0.048, 0.59);
  tone('pieceMove', 783.99, 0.55, 'sine', 0.048, 0.59);
  // Soft celebratory sparkle burst
  noiseBurst('pieceMove', 0.22, 3400, 1.2, 0.025, 0.62);
};
