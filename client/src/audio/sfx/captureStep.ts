import { tone } from '../engine/synth.js';

export const playCaptureStep = (stepIndex: number, totalSteps: number) => {
  const ratio = totalSteps > 1 ? Math.min(1, stepIndex / (totalSteps - 1)) : 1;
  const freq = 680 - ratio * 380;
  tone('pieceMove', freq, 0.035, 'triangle', 0.044, 0, freq * 0.86);
};
