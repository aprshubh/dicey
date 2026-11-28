import { tone } from '../engine/synth.js';

export const playNoMoves = () => {
  tone('dice', 255, 0.075, 'sine', 0.048, 0, 200);
};
