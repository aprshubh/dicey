export type MusicTrackId = 'royal' | 'lofi' | 'arcade';
export type SoundPackId = 'royal' | 'wood' | 'arcade';

export interface AudioSettings {
  master: boolean;
  dice: boolean;
  pieceMove: boolean;
  touch: boolean;
  chat: boolean;
  music: boolean;
  musicTrack: MusicTrackId;
  soundPack: SoundPackId;
}

export const MUSIC_TRACK_OPTIONS: ReadonlyArray<{
  id: MusicTrackId;
  label: string;
  description: string;
}> = [
  { id: 'royal', label: 'Royal Groove', description: 'Cheerful Ludo-style festive groove' },
  { id: 'lofi', label: 'Chill Lo-Fi', description: 'Warm electric piano & soft beat' },
  { id: 'arcade', label: 'Upbeat Board', description: 'Bouncy marimba & woodblock vibe' },
];

export const SOUND_PACK_OPTIONS: ReadonlyArray<{
  id: SoundPackId;
  label: string;
  description: string;
}> = [
  { id: 'royal', label: 'Ludo Classic', description: 'Punchy, joyful Ludo King-style SFX' },
  { id: 'wood', label: 'Wooden', description: 'Warm acoustic wood & bell tones' },
  { id: 'arcade', label: 'Pop Arcade', description: 'Crisp bubble pops & modern chimes' },
];

const LEGACY_SOUND_STORAGE_KEY = 'dicey:sound';
const AUDIO_SETTINGS_STORAGE_KEY = 'dicey:audio-settings';

const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  master: true,
  dice: true,
  pieceMove: true,
  touch: true,
  chat: true,
  music: true,
  musicTrack: 'royal',
  soundPack: 'royal',
};

const VALID_TRACKS = new Set<MusicTrackId>(['royal', 'lofi', 'arcade']);
const VALID_PACKS = new Set<SoundPackId>(['royal', 'wood', 'arcade']);

let audioCtx: AudioContext | null = null;
let masterGain: GainNode | null = null;
let musicBus: GainNode | null = null;
let musicDuckGain: GainNode | null = null;
let musicGain: GainNode | null = null;
let noiseBuffer: AudioBuffer | null = null;

// Lookahead background music scheduler state
let musicTimerId: number | null = null;
let musicStepIndex = 0;
let nextStepTime = 0;
let musicActive = false;
let activeTrackId: MusicTrackId = DEFAULT_AUDIO_SETTINGS.musicTrack;
let gestureHooksAttached = false;

type AudioSettingsListener = (settings: AudioSettings) => void;
const settingsListeners = new Set<AudioSettingsListener>();

const loadInitialAudioSettings = (): AudioSettings => {
  if (typeof window === 'undefined') return { ...DEFAULT_AUDIO_SETTINGS };
  try {
    const raw = window.localStorage.getItem(AUDIO_SETTINGS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AudioSettings>;
      return {
        master: typeof parsed.master === 'boolean' ? parsed.master : DEFAULT_AUDIO_SETTINGS.master,
        dice: typeof parsed.dice === 'boolean' ? parsed.dice : DEFAULT_AUDIO_SETTINGS.dice,
        pieceMove:
          typeof parsed.pieceMove === 'boolean' ? parsed.pieceMove : DEFAULT_AUDIO_SETTINGS.pieceMove,
        touch: typeof parsed.touch === 'boolean' ? parsed.touch : DEFAULT_AUDIO_SETTINGS.touch,
        chat: typeof parsed.chat === 'boolean' ? parsed.chat : DEFAULT_AUDIO_SETTINGS.chat,
        music: typeof parsed.music === 'boolean' ? parsed.music : DEFAULT_AUDIO_SETTINGS.music,
        musicTrack:
          typeof parsed.musicTrack === 'string' && VALID_TRACKS.has(parsed.musicTrack as MusicTrackId)
            ? (parsed.musicTrack as MusicTrackId)
            : DEFAULT_AUDIO_SETTINGS.musicTrack,
        soundPack:
          typeof parsed.soundPack === 'string' && VALID_PACKS.has(parsed.soundPack as SoundPackId)
            ? (parsed.soundPack as SoundPackId)
            : DEFAULT_AUDIO_SETTINGS.soundPack,
      };
    }
    const legacy = window.localStorage.getItem(LEGACY_SOUND_STORAGE_KEY);
    if (legacy === '0') {
      return { ...DEFAULT_AUDIO_SETTINGS, master: false };
    }
  } catch {
    // ignore storage errors
  }
  return { ...DEFAULT_AUDIO_SETTINGS };
};

let audioSettings: AudioSettings = loadInitialAudioSettings();

const persistAudioSettings = () => {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(AUDIO_SETTINGS_STORAGE_KEY, JSON.stringify(audioSettings));
    window.localStorage.setItem(LEGACY_SOUND_STORAGE_KEY, audioSettings.master ? '1' : '0');
  } catch {
    // ignore storage errors
  }
};

const ensureAudioNodes = (): {
  ctx: AudioContext;
  out: GainNode;
  musicIn: GainNode;
  musicOut: GainNode;
  duck: GainNode;
} | null => {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;

  if (!audioCtx) {
    audioCtx = new Ctor();
    const compressor = audioCtx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-14, audioCtx.currentTime);
    compressor.knee.setValueAtTime(18, audioCtx.currentTime);
    compressor.ratio.setValueAtTime(4, audioCtx.currentTime);
    compressor.attack.setValueAtTime(0.003, audioCtx.currentTime);
    compressor.release.setValueAtTime(0.14, audioCtx.currentTime);

    masterGain = audioCtx.createGain();
    masterGain.gain.setValueAtTime(0.92, audioCtx.currentTime);
    masterGain.connect(compressor);

    // Warm music bus with subtle stereo-style room echo for lush acoustic feel
    musicBus = audioCtx.createGain();
    musicBus.gain.setValueAtTime(1.0, audioCtx.currentTime);

    musicDuckGain = audioCtx.createGain();
    musicDuckGain.gain.setValueAtTime(1.0, audioCtx.currentTime);

    musicGain = audioCtx.createGain();
    musicGain.gain.setValueAtTime(0.0001, audioCtx.currentTime);

    const dryGain = audioCtx.createGain();
    dryGain.gain.setValueAtTime(0.86, audioCtx.currentTime);

    const delay = audioCtx.createDelay(1.0);
    delay.delayTime.setValueAtTime(0.28, audioCtx.currentTime);

    const echoFilter = audioCtx.createBiquadFilter();
    echoFilter.type = 'lowpass';
    echoFilter.frequency.setValueAtTime(1650, audioCtx.currentTime);

    const feedback = audioCtx.createGain();
    feedback.gain.setValueAtTime(0.22, audioCtx.currentTime);

    const wetGain = audioCtx.createGain();
    wetGain.gain.setValueAtTime(0.24, audioCtx.currentTime);

    musicBus.connect(dryGain);
    dryGain.connect(musicDuckGain);

    musicBus.connect(delay);
    delay.connect(echoFilter);
    echoFilter.connect(feedback);
    feedback.connect(delay);
    echoFilter.connect(wetGain);
    wetGain.connect(musicDuckGain);

    musicDuckGain.connect(musicGain);
    musicGain.connect(compressor);

    compressor.connect(audioCtx.destination);
  }

  if (audioCtx.state === 'suspended') {
    void audioCtx.resume();
  }
  return masterGain && musicBus && musicGain && musicDuckGain
    ? {
        ctx: audioCtx,
        out: masterGain,
        musicIn: musicBus,
        musicOut: musicGain,
        duck: musicDuckGain,
      }
    : null;
};

const getAudio = (
  category: keyof Omit<AudioSettings, 'master' | 'music' | 'musicTrack' | 'soundPack'>,
): { ctx: AudioContext; out: GainNode } | null => {
  if (!audioSettings.master || !audioSettings[category]) return null;
  const nodes = ensureAudioNodes();
  return nodes ? { ctx: nodes.ctx, out: nodes.out } : null;
};

const getNoiseBuffer = (ctx: AudioContext): AudioBuffer => {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) {
    return noiseBuffer;
  }
  const length = Math.floor(ctx.sampleRate * 0.35);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseBuffer = buffer;
  return buffer;
};

/** Smoothly ducks BGM during big game moments (six, capture, home, win) like Ludo King */
const duckMusic = (holdSeconds = 0.65, targetLevel = 0.36) => {
  if (!audioCtx || !musicDuckGain || !musicActive) return;
  const now = audioCtx.currentTime;
  musicDuckGain.gain.cancelScheduledValues(now);
  musicDuckGain.gain.setValueAtTime(Math.max(0.05, musicDuckGain.gain.value), now);
  musicDuckGain.gain.linearRampToValueAtTime(targetLevel, now + 0.05);
  musicDuckGain.gain.setValueAtTime(targetLevel, now + holdSeconds);
  musicDuckGain.gain.linearRampToValueAtTime(1.0, now + holdSeconds + 0.45);
};

/* =========================================
   MULTI-TRACK BOARD-GAME BACKGROUND MUSIC
   ========================================= */
const MUSIC_TARGET_GAIN = 0.62;
const LOOKAHEAD_SEC = 0.16;
const SCHEDULER_INTERVAL_MS = 55;

interface MusicTrackDef {
  stepSec: number; // 8th-note duration in seconds
  totalSteps: number;
  chords: ReadonlyArray<readonly number[]>;
  bass: ReadonlyArray<number | null>;
  melody: ReadonlyArray<number | null>;
  leadMode: 'santoor' | 'rhodes' | 'kalimba';
  percMode: 'tabla' | 'lofi' | 'wood';
}

// 1. Royal Groove (Default — Ludo King-inspired joyful festive groove, D major, ~102 BPM)
const ROYAL_TRACK: MusicTrackDef = {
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
  leadMode: 'santoor',
  percMode: 'tabla',
};

// 2. Chill Lo-Fi (Warm Rhodes chords + soft lo-fi beat, C major / Fmaj7, ~80 BPM)
const LOFI_TRACK: MusicTrackDef = {
  stepSec: 0.375,
  totalSteps: 32,
  chords: [
    [174.61, 220.0, 261.63, 329.63], // Fmaj7
    [164.81, 196.0, 246.94, 293.66], // Em7
    [146.83, 174.61, 220.0, 261.63], // Dm7
    [130.81, 196.0, 246.94, 293.66], // Cmaj9
  ],
  bass: [
    87.31, null, null, null, null, null, 87.31, null,
    82.41, null, null, null, null, null, 98.0, null,
    73.42, null, null, null, null, null, 87.31, null,
    65.41, null, null, null, 98.0, null, null, null,
  ],
  melody: [
    523.25, null, null, 659.25, null, 587.33, null, null,
    493.88, null, null, 587.33, null, 440.0, null, null,
    440.0, null, 523.25, null, 587.33, null, 523.25, null,
    392.0, null, null, 493.88, null, null, 392.0, null,
  ],
  leadMode: 'rhodes',
  percMode: 'lofi',
};

// 3. Upbeat Board (Playful bouncy kalimba & woodblock groove, G major, ~112 BPM)
const ARCADE_TRACK: MusicTrackDef = {
  stepSec: 0.268,
  totalSteps: 32,
  chords: [
    [196.0, 246.94, 293.66], // G
    [164.81, 196.0, 246.94], // Em
    [130.81, 164.81, 196.0, 246.94], // Cmaj7
    [146.83, 185.0, 220.0, 293.66], // D
  ],
  bass: [
    98.0, null, 146.83, null, 98.0, null, 123.47, null,
    82.41, null, 123.47, null, 82.41, null, 98.0, null,
    130.81, null, 196.0, null, 130.81, null, 164.81, null,
    146.83, null, 220.0, null, 146.83, null, 110.0, null,
  ],
  melody: [
    392.0, 493.88, 587.33, null, 783.99, null, 659.25, 587.33,
    493.88, null, 587.33, 659.25, null, 493.88, null, null,
    523.25, 659.25, 783.99, null, 659.25, 587.33, 523.25, null,
    587.33, null, 739.99, null, 587.33, null, 493.88, null,
  ],
  leadMode: 'kalimba',
  percMode: 'wood',
};

const MUSIC_TRACKS: Record<MusicTrackId, MusicTrackDef> = {
  royal: ROYAL_TRACK,
  lofi: LOFI_TRACK,
  arcade: ARCADE_TRACK,
};

const playMusicBass = (ctx: AudioContext, dest: AudioNode, freq: number, time: number, dur: number, tight: boolean) => {
  const osc = ctx.createOscillator();
  const sub = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();

  osc.type = 'triangle';
  osc.frequency.setValueAtTime(freq, time);
  sub.type = 'sine';
  sub.frequency.setValueAtTime(freq, time);

  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(tight ? 440 : 340, time);
  filter.frequency.exponentialRampToValueAtTime(160, time + dur);

  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.linearRampToValueAtTime(tight ? 0.055 : 0.048, time + 0.018);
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
  mode: MusicTrackDef['leadMode'],
) => {
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(mode === 'rhodes' ? 1150 : 980, time);
  filter.connect(dest);

  chord.forEach((freq, idx) => {
    const start = time + (mode === 'rhodes' ? idx * 0.022 : 0);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = mode === 'rhodes' ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(freq, start);
    if (mode === 'rhodes') {
      // Warm electric-piano harmonic body
      const overtone = ctx.createOscillator();
      const overGain = ctx.createGain();
      overtone.type = 'sine';
      overtone.frequency.setValueAtTime(freq * 2, start);
      overGain.gain.setValueAtTime(0.0001, start);
      overGain.gain.linearRampToValueAtTime(0.008, start + 0.03);
      overGain.gain.exponentialRampToValueAtTime(0.0001, start + Math.min(0.65, dur));
      overtone.connect(overGain);
      overGain.connect(filter);
      overtone.start(start);
      overtone.stop(start + Math.min(0.7, dur + 0.05));
    }

    const peak = mode === 'rhodes' ? 0.024 : 0.016;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(peak, start + (mode === 'rhodes' ? 0.04 : 0.24));
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);

    osc.connect(gain);
    gain.connect(filter);
    osc.start(start);
    osc.stop(start + dur + 0.06);
  });
};

const playMusicLead = (
  ctx: AudioContext,
  dest: AudioNode,
  freq: number,
  time: number,
  mode: MusicTrackDef['leadMode'],
) => {
  const osc = ctx.createOscillator();
  const harmonic = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();
  const harmGain = ctx.createGain();

  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(mode === 'santoor' ? 2200 : mode === 'kalimba' ? 2600 : 1450, time);
  filter.frequency.exponentialRampToValueAtTime(750, time + 0.36);

  osc.type = mode === 'rhodes' ? 'sine' : 'triangle';
  osc.frequency.setValueAtTime(freq, time);

  harmonic.type = 'sine';
  harmonic.frequency.setValueAtTime(freq * (mode === 'kalimba' ? 3 : 2), time);

  const decay = mode === 'kalimba' ? 0.32 : mode === 'santoor' ? 0.44 : 0.56;
  const peak = mode === 'rhodes' ? 0.028 : 0.032;

  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.linearRampToValueAtTime(peak, time + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + decay);

  harmGain.gain.setValueAtTime(0.0001, time);
  harmGain.gain.linearRampToValueAtTime(peak * 0.34, time + 0.006);
  harmGain.gain.exponentialRampToValueAtTime(0.0001, time + decay * 0.42);

  osc.connect(filter);
  harmonic.connect(harmGain);
  harmGain.connect(filter);
  filter.connect(gain);
  gain.connect(dest);

  osc.start(time);
  harmonic.start(time);
  osc.stop(time + decay + 0.05);
  harmonic.stop(time + decay * 0.45 + 0.03);
};

const playMusicPercussion = (
  ctx: AudioContext,
  dest: AudioNode,
  stepInBar: number,
  time: number,
  mode: MusicTrackDef['percMode'],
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
    g.gain.exponentialRampToValueAtTime(peak, time + 0.003);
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
    g.gain.linearRampToValueAtTime(peak, time + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    osc.connect(g);
    g.connect(dest);
    osc.start(time);
    osc.stop(time + dur + 0.02);
  };

  if (mode === 'tabla') {
    // Gentle tabla-inspired groove: warm bayan on 0 & 4, crisp dayan tap on 2 & 6, soft shaker on odds
    if (stepInBar === 0 || stepInBar === 4) {
      playDrum(155, 84, 0.14, 0.048);
    }
    if (stepInBar === 2 || stepInBar === 6) {
      playDrum(330, 255, 0.065, 0.026);
    }
    if (stepInBar % 2 === 1) {
      playNoise(0.032, 5200, 1.8, 0.012);
    }
  } else if (mode === 'lofi') {
    // Mellow lo-fi kick on 0 & 5, soft brushed snare on 4, quiet hat on evens
    if (stepInBar === 0 || stepInBar === 5) {
      playDrum(118, 46, 0.13, 0.052);
    }
    if (stepInBar === 4) {
      playNoise(0.065, 1900, 1.1, 0.022);
    }
    if (stepInBar % 2 === 0) {
      playNoise(0.024, 6200, 2.2, 0.009);
    }
  } else {
    // Upbeat wooden table groove: soft kick on 0 & 4, crisp woodblock on 2 & 6, light shaker
    if (stepInBar === 0 || stepInBar === 4) {
      playDrum(135, 60, 0.1, 0.045);
    }
    if (stepInBar === 2 || stepInBar === 6) {
      playDrum(720, 640, 0.04, 0.022);
    }
    if (stepInBar % 2 === 1) {
      playNoise(0.025, 4800, 2.0, 0.011);
    }
  }
};

const scheduleTrackStep = (ctx: AudioContext, dest: AudioNode, track: MusicTrackDef, step: number, time: number) => {
  const stepInBar = step % 8;
  const barIndex = Math.floor(step / 8) % track.chords.length;

  // Chord pad / Rhodes hit at start of each 8-step bar
  if (stepInBar === 0) {
    playMusicChord(ctx, dest, track.chords[barIndex], time, track.stepSec * 7.6, track.leadMode);
  }

  // Bass note
  const bassFreq = track.bass[step % track.bass.length];
  if (bassFreq) {
    playMusicBass(ctx, dest, bassFreq, time, track.stepSec * 1.85, track.leadMode === 'kalimba');
  }

  // Lead melody note
  const leadFreq = track.melody[step % track.melody.length];
  if (leadFreq) {
    playMusicLead(ctx, dest, leadFreq, time, track.leadMode);
  }

  // Subtle rhythm layer
  playMusicPercussion(ctx, dest, stepInBar, time, track.percMode);
};

const pumpMusicScheduler = () => {
  if (!musicActive || !audioSettings.master || !audioSettings.music) return;
  if (typeof document !== 'undefined' && document.hidden) return;
  const nodes = ensureAudioNodes();
  if (!nodes || nodes.ctx.state !== 'running') return;

  const { ctx, musicIn } = nodes;
  const track = MUSIC_TRACKS[audioSettings.musicTrack] ?? ROYAL_TRACK;

  if (nextStepTime < ctx.currentTime - 0.1) {
    nextStepTime = ctx.currentTime + 0.04;
  }

  while (nextStepTime < ctx.currentTime + LOOKAHEAD_SEC) {
    scheduleTrackStep(ctx, musicIn, track, musicStepIndex, nextStepTime);
    musicStepIndex = (musicStepIndex + 1) % track.totalSteps;
    nextStepTime += track.stepSec;
  }
};

const startBackgroundMusicLoop = (resetPosition = false) => {
  if (typeof window === 'undefined') return;
  if (!audioSettings.master || !audioSettings.music) return;
  const nodes = ensureAudioNodes();
  if (!nodes) return;

  const { ctx, musicOut } = nodes;
  const now = ctx.currentTime;
  musicOut.gain.cancelScheduledValues(now);
  musicOut.gain.setValueAtTime(Math.max(0.0001, musicOut.gain.value), now);
  musicOut.gain.linearRampToValueAtTime(MUSIC_TARGET_GAIN, now + 0.25);

  if (resetPosition || activeTrackId !== audioSettings.musicTrack) {
    activeTrackId = audioSettings.musicTrack;
    musicStepIndex = 0;
    nextStepTime = now + 0.06;
  }

  if (musicActive) {
    pumpMusicScheduler();
    return;
  }
  musicActive = true;
  nextStepTime = now + 0.06;
  pumpMusicScheduler();
  musicTimerId = window.setInterval(pumpMusicScheduler, SCHEDULER_INTERVAL_MS);
};

const stopBackgroundMusicLoop = () => {
  musicActive = false;
  if (musicTimerId !== null && typeof window !== 'undefined') {
    window.clearInterval(musicTimerId);
    musicTimerId = null;
  }
  if (audioCtx && musicGain) {
    const now = audioCtx.currentTime;
    musicGain.gain.cancelScheduledValues(now);
    musicGain.gain.setValueAtTime(Math.max(0.0001, musicGain.gain.value), now);
    musicGain.gain.linearRampToValueAtTime(0.0001, now + 0.16);
  }
};

export const syncBackgroundMusic = () => {
  if (audioSettings.master && audioSettings.music) {
    startBackgroundMusicLoop();
  } else {
    stopBackgroundMusicLoop();
  }
};

export const initAudioSystem = () => {
  if (typeof window === 'undefined' || gestureHooksAttached) return;
  gestureHooksAttached = true;

  const unlockOnGesture = () => {
    if (audioSettings.master && audioSettings.music) {
      startBackgroundMusicLoop();
    }
  };

  window.addEventListener('pointerdown', unlockOnGesture, { passive: true });
  window.addEventListener('keydown', unlockOnGesture, { passive: true });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      stopBackgroundMusicLoop();
    } else if (audioSettings.master && audioSettings.music) {
      startBackgroundMusicLoop();
    }
  });
};

const notifySettingsListeners = () => {
  const snapshot = { ...audioSettings };
  settingsListeners.forEach((fn) => fn(snapshot));
};

export const getAudioSettings = (): AudioSettings => ({ ...audioSettings });

export const updateAudioSettings = (partial: Partial<AudioSettings>): AudioSettings => {
  const prevTrack = audioSettings.musicTrack;
  audioSettings = { ...audioSettings, ...partial };
  persistAudioSettings();
  if (partial.musicTrack && partial.musicTrack !== prevTrack && audioSettings.master && audioSettings.music) {
    startBackgroundMusicLoop(true);
  } else {
    syncBackgroundMusic();
  }
  notifySettingsListeners();
  return { ...audioSettings };
};

export const subscribeAudioSettings = (listener: AudioSettingsListener): (() => void) => {
  settingsListeners.add(listener);
  return () => {
    settingsListeners.delete(listener);
  };
};

// Backward-compatible master helpers
export const setSoundEnabled = (enabled: boolean) => {
  updateAudioSettings({ master: enabled });
};

export const isSoundEnabled = (): boolean => audioSettings.master;

/* =========================================
   MULTI-PACK SOUND EFFECTS (SFX)
   ========================================= */
type SfxCategory = keyof Omit<AudioSettings, 'master' | 'music' | 'musicTrack' | 'soundPack'>;

const tone = (
  category: SfxCategory,
  freq: number,
  duration: number,
  type: OscillatorType = 'sine',
  gainPeak = 0.08,
  delay = 0,
  endFreq?: number,
) => {
  const audio = getAudio(category);
  if (!audio) return;
  const { ctx, out } = audio;
  const now = ctx.currentTime + delay;

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
  }

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainPeak, now + Math.min(0.012, duration * 0.25));
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(gain);
  gain.connect(out);
  osc.start(now);
  osc.stop(now + duration + 0.02);
};

const noiseBurst = (
  category: SfxCategory,
  duration: number,
  filterFreq: number,
  q: number,
  gainPeak: number,
  delay = 0,
) => {
  const audio = getAudio(category);
  if (!audio) return;
  const { ctx, out } = audio;
  const now = ctx.currentTime + delay;

  const src = ctx.createBufferSource();
  src.buffer = getNoiseBuffer(ctx);

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(filterFreq, now);
  filter.Q.setValueAtTime(q, now);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(out);
  src.start(now);
  src.stop(now + duration + 0.015);
};

const HOP_SCALE = [392.0, 440.0, 493.88, 587.33, 659.25, 783.99, 880.0];

export const soundFx = {
  click() {
    const pack = audioSettings.soundPack;
    if (pack === 'wood') {
      tone('touch', 520, 0.028, 'triangle', 0.055, 0, 340);
      noiseBurst('touch', 0.014, 1500, 3.0, 0.032, 0);
      return;
    }
    if (pack === 'arcade') {
      tone('touch', 560, 0.04, 'sine', 0.055, 0, 860);
      return;
    }
    // Royal / Ludo Classic: crisp soft tactile bubble-wood tap
    tone('touch', 680, 0.032, 'sine', 0.052, 0, 480);
    noiseBurst('touch', 0.015, 2100, 2.6, 0.026, 0);
  },

  diceRoll() {
    const pack = audioSettings.soundPack;
    const tapTimes = [0, 0.052, 0.11, 0.18, 0.265, 0.365, 0.47, 0.56];
    if (pack === 'wood') {
      const pitches = [240, 295, 260, 330, 275, 310, 245, 195];
      tapTimes.forEach((delay, idx) => {
        const isFinal = idx === tapTimes.length - 1;
        noiseBurst('dice', isFinal ? 0.042 : 0.024, isFinal ? 1050 : 1450 + idx * 80, 3.6, isFinal ? 0.11 : 0.065, delay);
        tone('dice', pitches[idx], isFinal ? 0.07 : 0.034, 'triangle', isFinal ? 0.075 : 0.042, delay, pitches[idx] * 0.68);
      });
      return;
    }
    if (pack === 'arcade') {
      const pitches = [420, 520, 480, 590, 510, 640, 560, 440];
      tapTimes.forEach((delay, idx) => {
        const isFinal = idx === tapTimes.length - 1;
        tone('dice', pitches[idx], isFinal ? 0.065 : 0.03, 'sine', isFinal ? 0.075 : 0.048, delay, pitches[idx] * 1.18);
        noiseBurst('dice', 0.016, 2600, 2.4, 0.025, delay);
      });
      return;
    }
    // Royal / Ludo Classic: realistic decelerating dice rattle + crisp board settle
    const pitches = [320, 405, 355, 445, 375, 460, 335, 270];
    tapTimes.forEach((delay, idx) => {
      const isFinal = idx === tapTimes.length - 1;
      noiseBurst('dice', isFinal ? 0.04 : 0.025, isFinal ? 1350 : 1850 + idx * 115, 3.2, isFinal ? 0.115 : 0.068, delay);
      tone('dice', pitches[idx], isFinal ? 0.065 : 0.032, 'triangle', isFinal ? 0.072 : 0.042, delay, pitches[idx] * 0.72);
    });
  },

  step(stepIndex = 0) {
    const pack = audioSettings.soundPack;
    const freq = HOP_SCALE[Math.min(stepIndex, HOP_SCALE.length - 1)];
    if (pack === 'wood') {
      // Warm acoustic marimba/woodblock tap
      tone('pieceMove', freq * 0.85, 0.055, 'triangle', 0.08, 0, freq * 0.78);
      noiseBurst('pieceMove', 0.014, 1300, 3.2, 0.032, 0);
      return;
    }
    if (pack === 'arcade') {
      // Bouncy bubble pop
      tone('pieceMove', freq * 0.82, 0.062, 'sine', 0.082, 0, freq * 1.24);
      return;
    }
    // Royal / Ludo Classic: snappy, satisfying wooden/plastic *tok* hop
    tone('pieceMove', freq * 1.12, 0.058, 'sine', 0.078, 0, freq * 0.96);
    tone('pieceMove', freq * 2, 0.026, 'triangle', 0.024, 0);
    noiseBurst('pieceMove', 0.014, 1750, 2.8, 0.028, 0);
  },

  six() {
    duckMusic(0.55, 0.45);
    const pack = audioSettings.soundPack;
    if (pack === 'wood') {
      const notes = [440.0, 554.37, 659.25, 880.0];
      notes.forEach((n, idx) => {
        tone('dice', n, idx === 3 ? 0.28 : 0.12, 'triangle', 0.078, idx * 0.058);
      });
      return;
    }
    if (pack === 'arcade') {
      const notes = [587.33, 739.99, 880.0, 1174.66];
      notes.forEach((n, idx) => {
        const d = idx * 0.048;
        tone('dice', n, idx === 3 ? 0.24 : 0.09, 'sine', 0.082, d, n * 1.03);
      });
      return;
    }
    // Royal / Ludo Classic: bright celebratory golden bell chime
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      const delay = idx * 0.052;
      tone('dice', n, idx === notes.length - 1 ? 0.28 : 0.11, 'triangle', 0.082, delay);
      tone('dice', n * 2, 0.09, 'sine', 0.026, delay);
    });
  },

  capture() {
    duckMusic(0.75, 0.34);
    const pack = audioSettings.soundPack;
    if (pack === 'wood') {
      // Deep solid wooden slam + muted knock
      noiseBurst('pieceMove', 0.055, 820, 1.5, 0.14, 0);
      tone('pieceMove', 260, 0.18, 'triangle', 0.11, 0, 95);
      tone('pieceMove', 190, 0.14, 'sine', 0.08, 0.06, 85);
      return;
    }
    if (pack === 'arcade') {
      // Zappy laser-slide KO
      noiseBurst('pieceMove', 0.045, 2200, 1.8, 0.09, 0);
      tone('pieceMove', 880, 0.22, 'sawtooth', 0.065, 0, 180);
      tone('pieceMove', 440, 0.24, 'triangle', 0.08, 0.03, 120);
      return;
    }
    // Royal / Ludo Classic: punchy cut slap + iconic descending whistle
    noiseBurst('pieceMove', 0.065, 1150, 1.25, 0.14, 0);
    tone('pieceMove', 680, 0.14, 'sawtooth', 0.062, 0, 220);
    tone('pieceMove', 560, 0.26, 'triangle', 0.095, 0.028, 135);
  },

  captureStep(stepIndex: number, totalSteps: number) {
    const ratio = totalSteps > 1 ? Math.min(1, stepIndex / (totalSteps - 1)) : 1;
    const freq = 680 - ratio * 380;
    const oscType: OscillatorType = audioSettings.soundPack === 'arcade' ? 'sine' : 'triangle';
    tone('pieceMove', freq, 0.035, oscType, 0.044, 0, freq * 0.86);
  },

  captureLand() {
    tone('pieceMove', 220, 0.12, 'sine', 0.085, 0, 105);
    noiseBurst('pieceMove', 0.028, 720, 2.0, 0.045, 0);
  },

  safe() {
    const pack = audioSettings.soundPack;
    if (pack === 'wood') {
      tone('pieceMove', 587.33, 0.13, 'triangle', 0.068, 0);
      tone('pieceMove', 880.0, 0.2, 'sine', 0.068, 0.06);
      return;
    }
    // Royal & Arcade: crystalline star-cell bell sparkle
    tone('pieceMove', 659.25, 0.11, 'sine', 0.064, 0);
    tone('pieceMove', 987.77, 0.18, 'sine', 0.07, 0.052);
    tone('pieceMove', 1318.5, 0.18, 'sine', 0.036, 0.09);
  },

  home() {
    duckMusic(0.85, 0.35);
    const notes = [523.25, 659.25, 783.99, 987.77, 1046.5];
    notes.forEach((n, idx) => {
      const delay = idx * 0.065;
      const isLast = idx === notes.length - 1;
      tone('pieceMove', n, isLast ? 0.38 : 0.13, 'triangle', isLast ? 0.098 : 0.078, delay);
      tone('pieceMove', n * 2, isLast ? 0.26 : 0.08, 'sine', 0.028, delay);
    });
  },

  forfeit() {
    tone('dice', 300, 0.11, 'triangle', 0.068, 0, 220);
    tone('dice', 210, 0.18, 'triangle', 0.074, 0.11, 140);
  },

  noMoves() {
    tone('dice', 255, 0.075, 'sine', 0.048, 0, 200);
  },

  chatMessage() {
    const pack = audioSettings.soundPack;
    if (pack === 'wood') {
      tone('chat', 587.33, 0.07, 'triangle', 0.055, 0);
      tone('chat', 783.99, 0.11, 'sine', 0.055, 0.06);
      return;
    }
    // Royal & Arcade: WhatsApp-style warm double pop
    tone('chat', 640, 0.06, 'sine', 0.052, 0, 760);
    tone('chat', 880, 0.11, 'sine', 0.058, 0.055, 960);
  },

  win() {
    duckMusic(1.5, 0.25);
    const melody = [
      { n: 523.25, d: 0, len: 0.13 },
      { n: 659.25, d: 0.1, len: 0.13 },
      { n: 783.99, d: 0.2, len: 0.14 },
      { n: 1046.5, d: 0.31, len: 0.18 },
      { n: 783.99, d: 0.48, len: 0.12 },
      { n: 1046.5, d: 0.59, len: 0.58 },
    ];
    melody.forEach(({ n, d, len }) => {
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
