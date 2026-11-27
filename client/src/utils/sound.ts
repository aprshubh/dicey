let audioCtx: AudioContext | null = null;
let masterGain: GainNode | null = null;
let noiseBuffer: AudioBuffer | null = null;

const SOUND_STORAGE_KEY = 'dicey:sound';

const loadInitialSoundPref = (): boolean => {
  if (typeof window === 'undefined') return true;
  try {
    const saved = window.localStorage.getItem(SOUND_STORAGE_KEY);
    return saved === null ? true : saved !== '0';
  } catch {
    return true;
  }
};

let soundEnabled = loadInitialSoundPref();

const getAudio = (): { ctx: AudioContext; out: GainNode } | null => {
  if (!soundEnabled || typeof window === 'undefined') return null;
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
    compressor.connect(audioCtx.destination);
  }

  if (audioCtx.state === 'suspended') {
    void audioCtx.resume();
  }
  return masterGain ? { ctx: audioCtx, out: masterGain } : null;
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

export const setSoundEnabled = (enabled: boolean) => {
  soundEnabled = enabled;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(SOUND_STORAGE_KEY, enabled ? '1' : '0');
    } catch {
      // ignore storage errors
    }
  }
};

export const isSoundEnabled = (): boolean => soundEnabled;

const tone = (
  freq: number,
  duration: number,
  type: OscillatorType = 'sine',
  gainPeak = 0.08,
  delay = 0,
  endFreq?: number,
) => {
  const audio = getAudio();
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
  duration: number,
  filterFreq: number,
  q: number,
  gainPeak: number,
  delay = 0,
) => {
  const audio = getAudio();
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
    tone(740, 0.032, 'sine', 0.045, 0, 520);
    noiseBurst(0.018, 2200, 2.4, 0.028, 0);
  },

  diceRoll() {
    // Realistic decelerating wooden dice rattle + settle tap synced to the 600ms 3D tumble
    const tapTimes = [0, 0.055, 0.115, 0.185, 0.27, 0.37, 0.47, 0.56];
    const pitches = [310, 390, 340, 430, 360, 450, 320, 275];
    tapTimes.forEach((delay, idx) => {
      const isFinal = idx === tapTimes.length - 1;
      noiseBurst(isFinal ? 0.038 : 0.024, isFinal ? 1300 : 1750 + idx * 110, 3.2, isFinal ? 0.1 : 0.062, delay);
      tone(pitches[idx], isFinal ? 0.06 : 0.032, 'triangle', isFinal ? 0.065 : 0.038, delay, pitches[idx] * 0.72);
    });
  },

  step(stepIndex = 0) {
    // Warm wooden marimba hop
    const freq = HOP_SCALE[Math.min(stepIndex, HOP_SCALE.length - 1)];
    tone(freq * 1.08, 0.062, 'sine', 0.07, 0, freq);
    tone(freq * 2, 0.03, 'triangle', 0.02, 0);
    noiseBurst(0.015, 1600, 2.5, 0.022, 0);
  },

  six() {
    // Bright celebratory golden chime
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      const delay = idx * 0.055;
      tone(n, idx === notes.length - 1 ? 0.24 : 0.11, 'triangle', 0.075, delay);
      tone(n * 2, 0.08, 'sine', 0.022, delay);
    });
  },

  capture() {
    // Punchy knock-out thump + descending whistle drop
    noiseBurst(0.055, 900, 1.4, 0.11, 0);
    tone(420, 0.11, 'sawtooth', 0.055, 0, 150);
    tone(190, 0.2, 'triangle', 0.095, 0.05, 82);
  },

  safe() {
    // Star-cell crystalline bell sparkle
    tone(659.25, 0.11, 'sine', 0.06, 0);
    tone(987.77, 0.18, 'sine', 0.065, 0.055);
    tone(1318.5, 0.16, 'sine', 0.03, 0.09);
  },

  home() {
    // Rising triumphant harp/marimba flourish
    const notes = [523.25, 659.25, 783.99, 987.77, 1046.5];
    notes.forEach((n, idx) => {
      const delay = idx * 0.068;
      const isLast = idx === notes.length - 1;
      tone(n, isLast ? 0.34 : 0.12, 'triangle', isLast ? 0.095 : 0.075, delay);
      tone(n * 2, isLast ? 0.24 : 0.08, 'sine', 0.024, delay);
    });
  },

  forfeit() {
    // Soft low descending double-tap for 3 sixes forfeit / turn lost
    tone(290, 0.11, 'triangle', 0.065, 0, 220);
    tone(210, 0.16, 'triangle', 0.07, 0.11, 145);
  },

  noMoves() {
    // Gentle muted wooden knock
    tone(260, 0.07, 'sine', 0.045, 0, 210);
  },

  chatMessage() {
    // Soft two-note notification pop for incoming chat messages
    tone(660, 0.065, 'sine', 0.05, 0, 740);
    tone(880, 0.11, 'sine', 0.055, 0.055, 932);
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
      tone(n, len, 'triangle', 0.085, d);
      tone(n * 0.5, len, 'sine', 0.04, d);
      tone(n * 2, len * 0.7, 'sine', 0.022, d);
    });
    // Final shimmering C-major chord
    tone(659.25, 0.5, 'sine', 0.045, 0.59);
    tone(783.99, 0.5, 'sine', 0.045, 0.59);
  },
};
