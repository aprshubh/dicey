import { duckMusic } from '../engine/audioContext.js';
import { tone } from '../engine/synth.js';

const SIX_NOTES = [523.25, 659.25, 783.99, 1046.5];

export const playSix = () => {
  duckMusic(0.55, 0.45);
  SIX_NOTES.forEach((n, idx) => {
    const delay = idx * 0.052;
    tone('dice', n, idx === SIX_NOTES.length - 1 ? 0.28 : 0.11, 'triangle', 0.082, delay);
    tone('dice', n * 2, 0.09, 'sine', 0.026, delay);
  });
};
