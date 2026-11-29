import {
  ensureAudioNodes,
  getAudioSettingsRef,
  getExistingAudioNodes,
  getNoiseBuffer,
  setMusicActiveFlag,
  subscribeAudioSettings,
} from './engine.js';

interface MusicTrackDef {
  stepSec: number; // 8th-note duration in seconds
  totalSteps: number;
  chords: ReadonlyArray<readonly number[]>;
  bass: ReadonlyArray<number | null>;
  melody: ReadonlyArray<number | null>;
}

// Warm ambient background music track (mellow D-major acoustic groove, ~98 BPM)
const ROYAL_TRACK: MusicTrackDef = {
  stepSec: 0.306,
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

const playMusicBass = (
  ctx: AudioContext,
  dest: AudioNode,
  freq: number,
  time: number,
  dur: number,
) => {
  const osc = ctx.createOscillator();
  const sub = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();

  osc.type = 'triangle';
  osc.frequency.setValueAtTime(freq, time);
  sub.type = 'sine';
  sub.frequency.setValueAtTime(freq, time);

  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(300, time);
  filter.frequency.exponentialRampToValueAtTime(150, time + dur);

  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.linearRampToValueAtTime(0.04, time + 0.022);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

  osc.connect(filter);
  sub.connect(filter);
  filter.connect(gain);
  gain.connect(dest);

  osc.start(time);
  sub.start(time);
  osc.stop(time + dur + 0.04);
  sub.stop(time + dur + 0.04);
};

const playMusicChord = (
  ctx: AudioContext,
  dest: AudioNode,
  chord: readonly number[],
  time: number,
  dur: number,
) => {
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(820, time);
  filter.connect(dest);

  chord.forEach((freq) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, time);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(0.014, time + 0.28);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc.connect(gain);
    gain.connect(filter);
    osc.start(time);
    osc.stop(time + dur + 0.06);
  });
};

const playMusicLead = (ctx: AudioContext, dest: AudioNode, freq: number, time: number) => {
  const osc = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();

  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(1400, time);
  filter.frequency.exponentialRampToValueAtTime(560, time + 0.38);

  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq * 0.5, time);

  const decay = 0.46;
  const peak = 0.026;

  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.linearRampToValueAtTime(peak, time + 0.018);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + decay);

  osc.connect(filter);
  filter.connect(gain);
  gain.connect(dest);

  osc.start(time);
  osc.stop(time + decay + 0.05);
};

const playMusicPercussion = (
  ctx: AudioContext,
  dest: AudioNode,
  stepInBar: number,
  time: number,
) => {
  const playNoise = (dur: number, freq: number, q: number, peak: number) => {
    const src = ctx.createBufferSource();
    src.buffer = getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freq, time);
    filter.Q.setValueAtTime(q, time);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(peak, time + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(dest);
    src.start(time);
    src.stop(time + dur + 0.015);
  };

  const playDrum = (startFreq: number, endFreq: number, dur: number, peak: number) => {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startFreq, time);
    osc.frequency.exponentialRampToValueAtTime(Math.max(32, endFreq), time + dur);
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(peak, time + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    osc.connect(g);
    g.connect(dest);
    osc.start(time);
    osc.stop(time + dur + 0.02);
  };

  if (stepInBar === 0 || stepInBar === 4) {
    playDrum(142, 78, 0.14, 0.036);
  }
  if (stepInBar === 2 || stepInBar === 6) {
    playDrum(280, 215, 0.065, 0.018);
  }
  if (stepInBar % 2 === 1) {
    playNoise(0.03, 2200, 1.3, 0.005);
  }
};

const MUSIC_TARGET_GAIN = 0.38;
const LOOKAHEAD_SEC = 0.16;
const SCHEDULER_INTERVAL_MS = 55;

let musicTimerId: number | null = null;
let musicStepIndex = 0;
let nextStepTime = 0;
let musicActive = false;
let gestureHooksAttached = false;

const scheduleTrackStep = (
  ctx: AudioContext,
  dest: AudioNode,
  track: MusicTrackDef,
  step: number,
  time: number,
) => {
  const stepInBar = step % 8;
  const barIndex = Math.floor(step / 8) % track.chords.length;

  if (stepInBar === 0) {
    playMusicChord(ctx, dest, track.chords[barIndex], time, track.stepSec * 7.6);
  }

  const bassFreq = track.bass[step % track.bass.length];
  if (bassFreq) {
    playMusicBass(ctx, dest, bassFreq, time, track.stepSec * 1.85);
  }

  const leadFreq = track.melody[step % track.melody.length];
  if (leadFreq) {
    playMusicLead(ctx, dest, leadFreq, time);
  }

  playMusicPercussion(ctx, dest, stepInBar, time);
};

const pumpMusicScheduler = () => {
  const settings = getAudioSettingsRef();
  if (!musicActive || !settings.master || !settings.music) return;
  if (typeof document !== 'undefined' && document.hidden) return;
  const nodes = ensureAudioNodes();
  if (!nodes || nodes.ctx.state !== 'running') return;

  const { ctx, musicIn } = nodes;
  if (nextStepTime < ctx.currentTime - 0.1) {
    nextStepTime = ctx.currentTime + 0.04;
  }

  while (nextStepTime < ctx.currentTime + LOOKAHEAD_SEC) {
    scheduleTrackStep(ctx, musicIn, ROYAL_TRACK, musicStepIndex, nextStepTime);
    musicStepIndex = (musicStepIndex + 1) % ROYAL_TRACK.totalSteps;
    nextStepTime += ROYAL_TRACK.stepSec;
  }
};

const startBackgroundMusicLoop = () => {
  if (typeof window === 'undefined') return;
  const settings = getAudioSettingsRef();
  if (!settings.master || !settings.music) return;
  const nodes = ensureAudioNodes();
  if (!nodes) return;

  const { ctx, musicOut } = nodes;
  const now = ctx.currentTime;
  musicOut.gain.cancelScheduledValues(now);
  musicOut.gain.setValueAtTime(Math.max(0.0001, musicOut.gain.value), now);
  musicOut.gain.linearRampToValueAtTime(MUSIC_TARGET_GAIN, now + 0.35);

  if (musicActive) {
    pumpMusicScheduler();
    return;
  }
  musicActive = true;
  setMusicActiveFlag(true);
  nextStepTime = now + 0.06;
  pumpMusicScheduler();
  musicTimerId = window.setInterval(pumpMusicScheduler, SCHEDULER_INTERVAL_MS);
};

const stopBackgroundMusicLoop = () => {
  musicActive = false;
  setMusicActiveFlag(false);
  if (musicTimerId !== null && typeof window !== 'undefined') {
    window.clearInterval(musicTimerId);
    musicTimerId = null;
  }
  const existing = getExistingAudioNodes();
  if (existing) {
    const now = existing.ctx.currentTime;
    existing.musicGain.gain.cancelScheduledValues(now);
    existing.musicGain.gain.setValueAtTime(Math.max(0.0001, existing.musicGain.gain.value), now);
    existing.musicGain.gain.linearRampToValueAtTime(0.0001, now + 0.22);
  }
};

const syncBackgroundMusic = () => {
  const settings = getAudioSettingsRef();
  if (settings.master && settings.music) {
    startBackgroundMusicLoop();
  } else {
    stopBackgroundMusicLoop();
  }
};

subscribeAudioSettings(syncBackgroundMusic);

export const initAudioSystem = () => {
  if (typeof window === 'undefined' || gestureHooksAttached) return;
  gestureHooksAttached = true;

  const unlockOnGesture = () => {
    const settings = getAudioSettingsRef();
    if (settings.master && settings.music) {
      startBackgroundMusicLoop();
    }
  };

  window.addEventListener('pointerdown', unlockOnGesture, { passive: true });
  window.addEventListener('keydown', unlockOnGesture, { passive: true });

  document.addEventListener('visibilitychange', () => {
    const settings = getAudioSettingsRef();
    if (document.hidden) {
      stopBackgroundMusicLoop();
    } else if (settings.master && settings.music) {
      startBackgroundMusicLoop();
    }
  });
};
