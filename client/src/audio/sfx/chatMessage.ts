import { tone } from '../engine/synth.js';

export const playChatMessage = () => {
  tone('chat', 640, 0.06, 'sine', 0.052, 0, 760);
  tone('chat', 880, 0.11, 'sine', 0.058, 0.055, 960);
};
