import { duckMusic } from '../engine/audioContext.js';
import { tone } from '../engine/synth.js';

const HOME_NOTES = [523.25, 659.25, 783.99, 987.77, 1046.5];

export const playHome = () => {
  duckMusic(0.85, 0.35);
  HOME_NOTES.forEach((n, idx) => {
    const delay = idx * 0.065;
    const isLast = idx === HOME_NOTES.length - 1;
    tone('pieceMove', n, isLast ? 0.38 : 0.13, 'triangle', isLast ? 0.098 : 0.078, delay);
    tone('pieceMove', n * 2, isLast ? 0.26 : 0.08, 'sine', 0.028, delay);
  });
};
