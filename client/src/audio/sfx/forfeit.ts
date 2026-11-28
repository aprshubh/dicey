import { tone } from '../engine/synth.js';

export const playForfeit = () => {
  tone('dice', 300, 0.11, 'triangle', 0.068, 0, 220);
  tone('dice', 210, 0.18, 'triangle', 0.074, 0.11, 140);
};
