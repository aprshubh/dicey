import { duckMusic, noiseBurst, sweptNoiseBurst, tone } from './engine.js';

// Synchronized with 0.86s smooth 3D dice toss & settle
const DICE_TAP_TIMES = [0, 0.075, 0.16, 0.265, 0.385, 0.52, 0.665, 0.785];
const DICE_PITCHES = [235, 285, 255, 305, 270, 315, 245, 205];
// Warm C-major pentatonic scale in comfortable mid-register (no piercing high octaves)
const HOP_SCALE = [261.63, 293.66, 329.63, 392.0, 440.0, 493.88, 523.25];
const SIX_NOTES = [329.63, 392.0, 493.88, 659.25];
const HOME_NOTES = [329.63, 392.0, 493.88, 587.33, 659.25];
const WIN_MELODY = [
  { n: 329.63, d: 0, len: 0.15 },
  { n: 392.0, d: 0.11, len: 0.15 },
  { n: 493.88, d: 0.22, len: 0.16 },
  { n: 659.25, d: 0.34, len: 0.2 },
  { n: 523.25, d: 0.52, len: 0.14 },
  { n: 659.25, d: 0.64, len: 0.56 },
];

export const soundFx = {
  click: () => {
    // Muted, tactile wooden tap
    tone('touch', 370, 0.036, 'sine', 0.03, 0, 240);
    noiseBurst('touch', 0.016, 860, 1.4, 0.01, 0);
  },

  diceRoll: () => {
    DICE_TAP_TIMES.forEach((delay, idx) => {
      const isFinal = idx === DICE_TAP_TIMES.length - 1;
      noiseBurst(
        'dice',
        isFinal ? 0.042 : 0.026,
        isFinal ? 740 : 880 + idx * 45,
        1.7,
        isFinal ? 0.038 : 0.022,
        delay,
      );
      tone(
        'dice',
        DICE_PITCHES[idx],
        isFinal ? 0.07 : 0.038,
        'sine',
        isFinal ? 0.042 : 0.026,
        delay,
        DICE_PITCHES[idx] * 0.76,
      );
    });
  },

  step: (stepIndex = 0) => {
    const freq = HOP_SCALE[Math.min(stepIndex, HOP_SCALE.length - 1)];
    tone('pieceMove', freq * 1.04, 0.068, 'sine', 0.044, 0, freq * 0.92);
    noiseBurst('pieceMove', 0.016, 680, 1.5, 0.009, 0);
  },

  six: () => {
    duckMusic(0.5, 0.56);
    SIX_NOTES.forEach((n, idx) => {
      const delay = idx * 0.058;
      const isLast = idx === SIX_NOTES.length - 1;
      tone('dice', n, isLast ? 0.3 : 0.13, 'sine', isLast ? 0.05 : 0.042, delay);
    });
  },

  capture: (durationSec = 0.74) => {
    const dur = Math.max(0.45, Math.min(1.2, durationSec));
    duckMusic(dur + 0.16, 0.5);
    // Soft, velvety falling glide + gentle air breeze (avoids harsh 1.5–3kHz whistle)
    tone('pieceMove', 520, 0.055, 'sine', 0.036, 0, 340);
    tone('pieceMove', 660, dur, 'sine', 0.042, 0.02, 210);
    tone('pieceMove', 330, dur * 0.95, 'sine', 0.024, 0.02, 115);
    sweptNoiseBurst('pieceMove', dur * 0.92, 1150, 320, 1.2, 0.024, 0.018);
  },

  captureStep: (stepIndex: number, totalSteps: number) => {
    const ratio = totalSteps > 1 ? Math.min(1, stepIndex / (totalSteps - 1)) : 1;
    const freq = 460 - ratio * 220;
    tone('pieceMove', freq, 0.04, 'sine', 0.028, 0, freq * 0.88);
  },

  captureLand: () => {
    tone('pieceMove', 185, 0.11, 'sine', 0.042, 0, 96);
    noiseBurst('pieceMove', 0.024, 480, 1.4, 0.016, 0);
  },

  safe: () => {
    tone('pieceMove', 440.0, 0.12, 'sine', 0.036, 0);
    tone('pieceMove', 659.25, 0.2, 'sine', 0.04, 0.058);
  },

  home: () => {
    duckMusic(0.75, 0.48);
    HOME_NOTES.forEach((n, idx) => {
      const delay = idx * 0.068;
      const isLast = idx === HOME_NOTES.length - 1;
      tone('pieceMove', n, isLast ? 0.36 : 0.14, 'sine', isLast ? 0.054 : 0.042, delay);
      tone('pieceMove', n * 0.5, isLast ? 0.28 : 0.1, 'sine', 0.02, delay);
    });
  },

  forfeit: () => {
    tone('dice', 260, 0.12, 'sine', 0.04, 0, 195);
    tone('dice', 190, 0.2, 'sine', 0.044, 0.11, 135);
  },

  noMoves: () => {
    tone('dice', 225, 0.085, 'sine', 0.032, 0, 175);
  },

  ladderClimb: () => {
    duckMusic(0.6, 0.52);
    const notes = [329.63, 369.99, 440.0, 493.88, 587.33, 659.25];
    notes.forEach((n, idx) => {
      const delay = idx * 0.07;
      tone('pieceMove', n, 0.14, 'sine', 0.042, delay);
    });
  },

  snakeBite: (durationSec = 0.8) => {
    const dur = Math.max(0.52, Math.min(1.15, durationSec));
    duckMusic(dur + 0.16, 0.5);
    noiseBurst('pieceMove', 0.065, 1650, 1.4, 0.02, 0);
    tone('pieceMove', 620, dur, 'sine', 0.042, 0.025, 195);
    tone('pieceMove', 310, dur * 0.95, 'sine', 0.024, 0.025, 108);
    sweptNoiseBurst('pieceMove', dur * 0.92, 1100, 300, 1.2, 0.024, 0.02);
  },

  chatMessage: () => {
    tone('chat', 440, 0.07, 'sine', 0.032, 0, 520);
    tone('chat', 587.33, 0.12, 'sine', 0.036, 0.06, 659.25);
  },

  win: () => {
    duckMusic(1.35, 0.38);
    WIN_MELODY.forEach(({ n, d, len }) => {
      tone('pieceMove', n, len, 'sine', 0.054, d);
      tone('pieceMove', n * 0.5, len, 'sine', 0.028, d);
    });
    // Warm resonant major chord
    tone('pieceMove', 392.0, 0.56, 'sine', 0.032, 0.64);
    tone('pieceMove', 493.88, 0.56, 'sine', 0.032, 0.64);
  },
};
