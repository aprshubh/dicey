import { duckMusic, noiseBurst, tone } from './engine.js';

const DICE_TAP_TIMES = [0, 0.052, 0.11, 0.18, 0.265, 0.365, 0.47, 0.56];
const DICE_PITCHES = [320, 405, 355, 445, 375, 460, 335, 270];
const HOP_SCALE = [392.0, 440.0, 493.88, 587.33, 659.25, 783.99, 880.0];
const SIX_NOTES = [523.25, 659.25, 783.99, 1046.5];
const HOME_NOTES = [523.25, 659.25, 783.99, 987.77, 1046.5];
const WIN_MELODY = [
  { n: 523.25, d: 0, len: 0.13 },
  { n: 659.25, d: 0.1, len: 0.13 },
  { n: 783.99, d: 0.2, len: 0.14 },
  { n: 1046.5, d: 0.31, len: 0.18 },
  { n: 783.99, d: 0.48, len: 0.12 },
  { n: 1046.5, d: 0.59, len: 0.58 },
];

export const soundFx = {
  click: () => {
    tone('touch', 680, 0.032, 'sine', 0.052, 0, 480);
    noiseBurst('touch', 0.015, 2100, 2.6, 0.026, 0);
  },

  diceRoll: () => {
    DICE_TAP_TIMES.forEach((delay, idx) => {
      const isFinal = idx === DICE_TAP_TIMES.length - 1;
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
        DICE_PITCHES[idx],
        isFinal ? 0.065 : 0.032,
        'triangle',
        isFinal ? 0.072 : 0.042,
        delay,
        DICE_PITCHES[idx] * 0.72,
      );
    });
  },

  step: (stepIndex = 0) => {
    const freq = HOP_SCALE[Math.min(stepIndex, HOP_SCALE.length - 1)];
    tone('pieceMove', freq * 1.12, 0.058, 'sine', 0.078, 0, freq * 0.96);
    tone('pieceMove', freq * 2, 0.026, 'triangle', 0.024, 0);
    noiseBurst('pieceMove', 0.014, 1750, 2.8, 0.028, 0);
  },

  six: () => {
    duckMusic(0.55, 0.45);
    SIX_NOTES.forEach((n, idx) => {
      const delay = idx * 0.052;
      tone('dice', n, idx === SIX_NOTES.length - 1 ? 0.28 : 0.11, 'triangle', 0.082, delay);
      tone('dice', n * 2, 0.09, 'sine', 0.026, delay);
    });
  },

  capture: () => {
    duckMusic(0.75, 0.34);
    noiseBurst('pieceMove', 0.065, 1150, 1.25, 0.14, 0);
    tone('pieceMove', 680, 0.14, 'sawtooth', 0.062, 0, 220);
    tone('pieceMove', 560, 0.26, 'triangle', 0.095, 0.028, 135);
  },

  captureStep: (stepIndex: number, totalSteps: number) => {
    const ratio = totalSteps > 1 ? Math.min(1, stepIndex / (totalSteps - 1)) : 1;
    const freq = 680 - ratio * 380;
    tone('pieceMove', freq, 0.035, 'triangle', 0.044, 0, freq * 0.86);
  },

  captureLand: () => {
    tone('pieceMove', 220, 0.12, 'sine', 0.085, 0, 105);
    noiseBurst('pieceMove', 0.028, 720, 2.0, 0.045, 0);
  },

  safe: () => {
    tone('pieceMove', 659.25, 0.11, 'sine', 0.064, 0);
    tone('pieceMove', 987.77, 0.18, 'sine', 0.07, 0.052);
    tone('pieceMove', 1318.5, 0.18, 'sine', 0.036, 0.09);
  },

  home: () => {
    duckMusic(0.85, 0.35);
    HOME_NOTES.forEach((n, idx) => {
      const delay = idx * 0.065;
      const isLast = idx === HOME_NOTES.length - 1;
      tone('pieceMove', n, isLast ? 0.38 : 0.13, 'triangle', isLast ? 0.098 : 0.078, delay);
      tone('pieceMove', n * 2, isLast ? 0.26 : 0.08, 'sine', 0.028, delay);
    });
  },

  forfeit: () => {
    tone('dice', 300, 0.11, 'triangle', 0.068, 0, 220);
    tone('dice', 210, 0.18, 'triangle', 0.074, 0.11, 140);
  },

  noMoves: () => {
    tone('dice', 255, 0.075, 'sine', 0.048, 0, 200);
  },

  ladderClimb: () => {
    duckMusic(0.65, 0.4);
    const notes = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];
    notes.forEach((n, idx) => {
      const delay = idx * 0.068;
      tone('pieceMove', n, 0.12, 'triangle', 0.078, delay);
      tone('pieceMove', n * 2, 0.06, 'sine', 0.024, delay);
    });
  },

  snakeBite: () => {
    duckMusic(0.75, 0.35);
    noiseBurst('pieceMove', 0.14, 3400, 1.8, 0.065, 0);
    tone('pieceMove', 620, 0.24, 'sawtooth', 0.055, 0.02, 180);
    tone('pieceMove', 420, 0.36, 'triangle', 0.082, 0.1, 110);
  },

  chatMessage: () => {
    tone('chat', 640, 0.06, 'sine', 0.052, 0, 760);
    tone('chat', 880, 0.11, 'sine', 0.058, 0.055, 960);
  },

  win: () => {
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
  },
};
