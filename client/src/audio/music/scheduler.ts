import {
  ensureAudioNodes,
  getExistingAudioNodes,
  setMusicActiveFlag,
} from '../engine/audioContext.js';
import { getAudioSettingsRef, subscribeAudioSettings } from '../engine/settings.js';
import {
  playMusicBass,
  playMusicChord,
  playMusicLead,
  playMusicPercussion,
} from './instruments.js';
import { ROYAL_TRACK, type MusicTrackDef } from './tracks.js';

const MUSIC_TARGET_GAIN = 0.62;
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
  musicOut.gain.linearRampToValueAtTime(MUSIC_TARGET_GAIN, now + 0.25);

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
    existing.musicGain.gain.linearRampToValueAtTime(0.0001, now + 0.16);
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
