import { noiseBurst, tone } from '../engine/synth.js';

const TAP_TIMES = [0, 0.052, 0.11, 0.18, 0.265, 0.365, 0.47, 0.56];
const PITCHES = [320, 405, 355, 445, 375, 460, 335, 270];

export const playDiceRoll = () => {
  TAP_TIMES.forEach((delay, idx) => {
    const isFinal = idx === TAP_TIMES.length - 1;
    noiseBurst(
      'dice',
      isFinal ? 0.04 : 0.025,
      isFinal ? 1350 : 1850 + idx * 115,
      3.2,
      isFinal ? 0.115 : 0.068,
      delay,
    );
    tone(
      'dice',
      PITCHES[idx],
      isFinal ? 0.065 : 0.032,
      'triangle',
      isFinal ? 0.072 : 0.042,
      delay,
      PITCHES[idx] * 0.72,
    );
  });
};
