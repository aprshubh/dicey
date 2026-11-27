export interface AudioSettings {
  master: boolean;
  dice: boolean;
  pieceMove: boolean;
  touch: boolean;
  chat: boolean;
  music: boolean;
}

const LEGACY_SOUND_STORAGE_KEY = 'dicey:sound';
const AUDIO_SETTINGS_STORAGE_KEY = 'dicey:audio-settings';

const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  master: true,
  dice: true,
  pieceMove: true,
  touch: true,
  chat: true,
  music: true,
};

let audioCtx: AudioContext | null = null;
let masterGain: GainNode | null = null;
let musicGain: GainNode | null = null;
let noiseBuffer: AudioBuffer | null = null;

// Background music scheduler state
let musicTimerId: number | null = null;
let musicStepIndex = 0;
let musicActive = false;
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

const ensureAudioNodes = (): { ctx: AudioContext; out: GainNode; musicOut: GainNode } | null => {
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
    compressor.release.setValueAtTime(0.12, audioCtx.currentTime);

    masterGain = audioCtx.createGain();
    masterGain.gain.setValueAtTime(0.9, audioCtx.currentTime);
    masterGain.connect(compressor);

    musicGain = audioCtx.createGain();
    musicGain.gain.setValueAtTime(0.0001, audioCtx.currentTime);
    musicGain.connect(compressor);

    compressor.connect(audioCtx.destination);
  }

  if (audioCtx.state === 'suspended') {
    void audioCtx.resume();
  }
  return masterGain && musicGain ? { ctx: audioCtx, out: masterGain, musicOut: musicGain } : null;
};

const getAudio = (category: keyof Omit<AudioSettings, 'master' | 'music'>): { ctx: AudioContext; out: GainNode } | null => {
  if (!audioSettings.master || !audioSettings[category]) return null;
  const nodes = ensureAudioNodes();
  return nodes ? { ctx: nodes.ctx, out: nodes.out } : null;
};

const getNoiseBuffer = (ctx: AudioContext): AudioBuffer => {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) {
    return noiseBuffer;
  }
  const length = Math.floor(ctx.sampleRate * 0.25);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseBuffer = buffer;
  return buffer;
};

/* =========================================
   AMBIENT CHILL BOARD-GAME BACKGROUND MUSIC
   ========================================= */
// Gentle 16-step lo-fi / marimba progression: Cmaj7 -> Am7 -> Fmaj7 -> G6
const MUSIC_CHORDS: ReadonlyArray<readonly number[]> = [
  [261.63, 329.63, 392.0, 493.88], // Cmaj7
  [220.0, 261.63, 329.63, 392.0], // Am7
  [174.61, 220.0, 261.63, 329.63], // Fmaj7
  [196.0, 246.94, 293.66, 329.63], // G6
];

// Soft pentatonic melody motif (null = rest for breathing room)
const MUSIC_MELODY: ReadonlyArray<number | null> = [
  523.25, null, 659.25, 587.33,
  523.25, null, 440.0, null,
  440.0, 523.25, 659.25, null,
  587.33, null, 493.88, 392.0,
];

const MUSIC_STEP_MS = 680; // Relaxed ~88 BPM eighth-feel groove

const scheduleMusicStep = () => {
  if (!musicActive || !audioSettings.master || !audioSettings.music) return;
  if (typeof document !== 'undefined' && document.hidden) return;
  const nodes = ensureAudioNodes();
  if (!nodes || nodes.ctx.state !== 'running') return;

  const { ctx, musicOut } = nodes;
  const now = ctx.currentTime;
  const step = musicStepIndex % 16;

  // Warm soft pad chord every 4 steps
  if (step % 4 === 0) {
    const chord = MUSIC_CHORDS[Math.floor(step / 4) % MUSIC_CHORDS.length];
    const padDur = (MUSIC_STEP_MS * 4) / 1000;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(920, now);
    filter.connect(musicOut);

    chord.forEach((freq) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq * 0.5, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.022, now + 0.35);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + padDur + 0.15);

      osc.connect(gain);
      gain.connect(filter);
      osc.start(now);
      osc.stop(now + padDur + 0.2);
    });
  }

  // Gentle marimba-like plucked note
  const noteFreq = MUSIC_MELODY[step];
  if (noteFreq) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1400, now);

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(noteFreq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.032, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.52);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(musicOut);
    osc.start(now);
    osc.stop(now + 0.58);
  }

  musicStepIndex = (musicStepIndex + 1) % 16;
};

const startBackgroundMusicLoop = () => {
  if (typeof window === 'undefined') return;
  if (!audioSettings.master || !audioSettings.music) return;
  const nodes = ensureAudioNodes();
  if (!nodes) return;

  const { ctx, musicOut } = nodes;
  const now = ctx.currentTime;
  musicOut.gain.cancelScheduledValues(now);
  musicOut.gain.setValueAtTime(Math.max(0.0001, musicOut.gain.value), now);
  musicOut.gain.linearRampToValueAtTime(0.85, now + 0.18);

  if (musicActive) return;
  musicActive = true;
  scheduleMusicStep();
  musicTimerId = window.setInterval(scheduleMusicStep, MUSIC_STEP_MS);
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
    musicGain.gain.linearRampToValueAtTime(0.0001, now + 0.14);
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
  audioSettings = { ...audioSettings, ...partial };
  persistAudioSettings();
  syncBackgroundMusic();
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
   SYNTHESIZED SOUND EFFECTS (SFX)
   ========================================= */
const tone = (
  category: keyof Omit<AudioSettings, 'master' | 'music'>,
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
  category: keyof Omit<AudioSettings, 'master' | 'music'>,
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

// Pentatonic hop scale for pleasant, musical pawn movement
const HOP_SCALE = [392.0, 440.0, 493.88, 587.33, 659.25, 783.99, 880.0];

export const soundFx = {
  click() {
    // Crisp tactile glass/wood UI tick
    tone('touch', 740, 0.032, 'sine', 0.045, 0, 520);
    noiseBurst('touch', 0.018, 2200, 2.4, 0.028, 0);
  },

  diceRoll() {
    // Realistic decelerating wooden dice rattle + settle tap synced to the 600ms 3D tumble
    const tapTimes = [0, 0.055, 0.115, 0.185, 0.27, 0.37, 0.47, 0.56];
    const pitches = [310, 390, 340, 430, 360, 450, 320, 275];
    tapTimes.forEach((delay, idx) => {
      const isFinal = idx === tapTimes.length - 1;
      noiseBurst('dice', isFinal ? 0.038 : 0.024, isFinal ? 1300 : 1750 + idx * 110, 3.2, isFinal ? 0.1 : 0.062, delay);
      tone('dice', pitches[idx], isFinal ? 0.06 : 0.032, 'triangle', isFinal ? 0.065 : 0.038, delay, pitches[idx] * 0.72);
    });
  },

  step(stepIndex = 0) {
    // Warm wooden marimba hop
    const freq = HOP_SCALE[Math.min(stepIndex, HOP_SCALE.length - 1)];
    tone('pieceMove', freq * 1.08, 0.062, 'sine', 0.07, 0, freq);
    tone('pieceMove', freq * 2, 0.03, 'triangle', 0.02, 0);
    noiseBurst('pieceMove', 0.015, 1600, 2.5, 0.022, 0);
  },

  six() {
    // Bright celebratory golden chime
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      const delay = idx * 0.055;
      tone('dice', n, idx === notes.length - 1 ? 0.24 : 0.11, 'triangle', 0.075, delay);
      tone('dice', n * 2, 0.08, 'sine', 0.022, delay);
    });
  },

  capture() {
    // Punchy knock-out thump + descending whistle drop
    noiseBurst('pieceMove', 0.055, 900, 1.4, 0.11, 0);
    tone('pieceMove', 420, 0.11, 'sawtooth', 0.055, 0, 150);
    tone('pieceMove', 190, 0.2, 'triangle', 0.095, 0.05, 82);
  },

  safe() {
    // Star-cell crystalline bell sparkle
    tone('pieceMove', 659.25, 0.11, 'sine', 0.06, 0);
    tone('pieceMove', 987.77, 0.18, 'sine', 0.065, 0.055);
    tone('pieceMove', 1318.5, 0.16, 'sine', 0.03, 0.09);
  },

  home() {
    // Rising triumphant harp/marimba flourish
    const notes = [523.25, 659.25, 783.99, 987.77, 1046.5];
    notes.forEach((n, idx) => {
      const delay = idx * 0.068;
      const isLast = idx === notes.length - 1;
      tone('pieceMove', n, isLast ? 0.34 : 0.12, 'triangle', isLast ? 0.095 : 0.075, delay);
      tone('pieceMove', n * 2, isLast ? 0.24 : 0.08, 'sine', 0.024, delay);
    });
  },

  forfeit() {
    // Soft low descending double-tap for 3 sixes forfeit / turn lost
    tone('dice', 290, 0.11, 'triangle', 0.065, 0, 220);
    tone('dice', 210, 0.16, 'triangle', 0.07, 0.11, 145);
  },

  noMoves() {
    // Gentle muted wooden knock
    tone('dice', 260, 0.07, 'sine', 0.045, 0, 210);
  },

  chatMessage() {
    // Soft two-note notification pop for incoming chat messages
    tone('chat', 660, 0.065, 'sine', 0.05, 0, 740);
    tone('chat', 880, 0.11, 'sine', 0.055, 0.055, 932);
  },

  win() {
    // Full royal victory fanfare with harmonic backing
    const melody = [
      { n: 523.25, d: 0, len: 0.13 },
      { n: 659.25, d: 0.1, len: 0.13 },
      { n: 783.99, d: 0.2, len: 0.14 },
      { n: 1046.5, d: 0.31, len: 0.18 },
      { n: 783.99, d: 0.48, len: 0.12 },
      { n: 1046.5, d: 0.59, len: 0.52 },
    ];
    melody.forEach(({ n, d, len }) => {
      tone('pieceMove', n, len, 'triangle', 0.085, d);
      tone('pieceMove', n * 0.5, len, 'sine', 0.04, d);
      tone('pieceMove', n * 2, len * 0.7, 'sine', 0.022, d);
    });
    // Final shimmering C-major chord
    tone('pieceMove', 659.25, 0.5, 'sine', 0.045, 0.59);
    tone('pieceMove', 783.99, 0.5, 'sine', 0.045, 0.59);
  },
};
