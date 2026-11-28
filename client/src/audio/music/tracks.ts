export interface MusicTrackDef {
  stepSec: number; // 8th-note duration in seconds
  totalSteps: number;
  chords: ReadonlyArray<readonly number[]>;
  bass: ReadonlyArray<number | null>;
  melody: ReadonlyArray<number | null>;
}

// Unified ambient background music track (Ludo-style festive groove, D major, ~102 BPM)
export const ROYAL_TRACK: MusicTrackDef = {
  stepSec: 0.294,
  totalSteps: 32,
  chords: [
    [293.66, 369.99, 440.0], // D
    [246.94, 293.66, 369.99], // Bm
    [196.0, 246.94, 293.66, 369.99], // Gmaj7
    [220.0, 277.18, 329.63, 392.0], // A7
  ],
  bass: [
    146.83, null, null, 110.0, 146.83, null, 164.81, null,
    123.47, null, null, 146.83, 123.47, null, 110.0, null,
    98.0, null, null, 146.83, 98.0, null, 110.0, null,
    110.0, null, null, 164.81, 110.0, null, 138.59, null,
  ],
  melody: [
    587.33, null, 659.25, 739.99, null, 587.33, 659.25, null,
    739.99, null, 587.33, 493.88, null, 587.33, null, null,
    493.88, null, 587.33, 659.25, 739.99, null, 659.25, 587.33,
    659.25, null, 554.37, 440.0, null, 493.88, 554.37, null,
  ],
};
