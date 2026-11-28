import { noiseBurst, tone } from '../engine/synth.js';

export const playClick = () => {
  tone('touch', 680, 0.032, 'sine', 0.052, 0, 480);
  noiseBurst('touch', 0.015, 2100, 2.6, 0.026, 0);
};
