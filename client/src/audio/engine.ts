export interface AudioSettings {
  master: boolean;
  dice: boolean;
  pieceMove: boolean;
  touch: boolean;
  chat: boolean;
  music: boolean;
  masterVolume: number; // 0..1
  sfxVolume: number; // 0..1
  musicVolume: number; // 0..1
  voiceVolume: number; // 0..1
}

export type SfxCategory = keyof Omit<
  AudioSettings,
  'master' | 'music' | 'masterVolume' | 'sfxVolume' | 'musicVolume' | 'voiceVolume'
>;
export type AudioSettingsListener = (settings: AudioSettings) => void;

export interface AudioGraphNodes {
  ctx: AudioContext;
  out: GainNode;
  musicIn: GainNode;
  musicOut: GainNode;
  duck: GainNode;
}

const LEGACY_SOUND_STORAGE_KEY = 'dicey:sound';
const AUDIO_SETTINGS_STORAGE_KEY = 'dicey:audio-settings';

// Boosted baseline gains so SFX and BGM sound clear, punchy & loud with headroom for sliders
export const BASE_SFX_GAIN = 6.8;
export const BASE_MUSIC_GAIN = 2.2;

const clampVolume = (value: unknown, fallback: number): number => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(1, Math.round(value * 100) / 100));
};

// Perceptual curve so dragging a slider from 0% -> 100% feels natural to human ears
export const perceptualGain = (volume: number): number => {
  const clamped = Math.max(0, Math.min(1, volume));
  return clamped <= 0.001 ? 0 : Math.pow(clamped, 1.45);
};

export const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  master: true,
  dice: true,
  pieceMove: true,
  touch: true,
  chat: true,
  music: true,
  masterVolume: 0.85,
  sfxVolume: 0.9,
  musicVolume: 0.65,
  voiceVolume: 0.95,
};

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
          typeof parsed.pieceMove === 'boolean'
            ? parsed.pieceMove
            : DEFAULT_AUDIO_SETTINGS.pieceMove,
        touch: typeof parsed.touch === 'boolean' ? parsed.touch : DEFAULT_AUDIO_SETTINGS.touch,
        chat: typeof parsed.chat === 'boolean' ? parsed.chat : DEFAULT_AUDIO_SETTINGS.chat,
        music: typeof parsed.music === 'boolean' ? parsed.music : DEFAULT_AUDIO_SETTINGS.music,
        masterVolume: clampVolume(parsed.masterVolume, DEFAULT_AUDIO_SETTINGS.masterVolume),
        sfxVolume: clampVolume(parsed.sfxVolume, DEFAULT_AUDIO_SETTINGS.sfxVolume),
        musicVolume: clampVolume(parsed.musicVolume, DEFAULT_AUDIO_SETTINGS.musicVolume),
        voiceVolume: clampVolume(parsed.voiceVolume, DEFAULT_AUDIO_SETTINGS.voiceVolume),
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

export const computeSfxGain = (settings: AudioSettings = audioSettings): number => {
  if (!settings.master) return 0.0001;
  const level = perceptualGain(settings.masterVolume) * perceptualGain(settings.sfxVolume);
  return Math.max(0.0001, BASE_SFX_GAIN * level);
};

export const computeMusicGain = (settings: AudioSettings = audioSettings): number => {
  if (!settings.master || !settings.music) return 0.0001;
  const level = perceptualGain(settings.masterVolume) * perceptualGain(settings.musicVolume);
  return Math.max(0.0001, BASE_MUSIC_GAIN * level);
};

const syncLiveGains = () => {
  if (!audioCtx) return;
  const now = audioCtx.currentTime;
  if (masterGain) {
    const targetSfx = computeSfxGain(audioSettings);
    masterGain.gain.cancelScheduledValues(now);
    masterGain.gain.setValueAtTime(Math.max(0.0001, masterGain.gain.value), now);
    masterGain.gain.linearRampToValueAtTime(targetSfx, now + 0.04);
  }
  if (musicGain && musicActiveFlag) {
    const targetMusic = computeMusicGain(audioSettings);
    musicGain.gain.cancelScheduledValues(now);
    musicGain.gain.setValueAtTime(Math.max(0.0001, musicGain.gain.value), now);
    musicGain.gain.linearRampToValueAtTime(targetMusic, now + 0.06);
  }
};

const persistAudioSettings = () => {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(AUDIO_SETTINGS_STORAGE_KEY, JSON.stringify(audioSettings));
    window.localStorage.setItem(LEGACY_SOUND_STORAGE_KEY, audioSettings.master ? '1' : '0');
  } catch {
    // ignore storage errors
  }
};

export const getAudioSettings = (): AudioSettings => ({ ...audioSettings });

export const getAudioSettingsRef = (): Readonly<AudioSettings> => audioSettings;

export const updateAudioSettings = (partial: Partial<AudioSettings>): AudioSettings => {
  audioSettings = {
    ...audioSettings,
    ...partial,
    masterVolume:
      partial.masterVolume !== undefined
        ? clampVolume(partial.masterVolume, audioSettings.masterVolume)
        : audioSettings.masterVolume,
    sfxVolume:
      partial.sfxVolume !== undefined
        ? clampVolume(partial.sfxVolume, audioSettings.sfxVolume)
        : audioSettings.sfxVolume,
    musicVolume:
      partial.musicVolume !== undefined
        ? clampVolume(partial.musicVolume, audioSettings.musicVolume)
        : audioSettings.musicVolume,
    voiceVolume:
      partial.voiceVolume !== undefined
        ? clampVolume(partial.voiceVolume, audioSettings.voiceVolume)
        : audioSettings.voiceVolume,
  };
  persistAudioSettings();
  syncLiveGains();
  const snapshot = { ...audioSettings };
  settingsListeners.forEach((fn) => fn(snapshot));
  return snapshot;
};

export const subscribeAudioSettings = (listener: AudioSettingsListener): (() => void) => {
  settingsListeners.add(listener);
  return () => {
    settingsListeners.delete(listener);
  };
};

// --- Web Audio graph & warm synth primitives ---

let audioCtx: AudioContext | null = null;
let masterGain: GainNode | null = null;
let musicBus: GainNode | null = null;
let musicDuckGain: GainNode | null = null;
let musicGain: GainNode | null = null;
let noiseBuffer: AudioBuffer | null = null;
let musicActiveFlag = false;

export const setMusicActiveFlag = (active: boolean) => {
  musicActiveFlag = active;
};

export const getExistingAudioNodes = (): { ctx: AudioContext; musicGain: GainNode } | null =>
  audioCtx && musicGain ? { ctx: audioCtx, musicGain } : null;

export const ensureAudioNodes = (): AudioGraphNodes | null => {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;

  if (!audioCtx) {
    audioCtx = new Ctor();
    const compressor = audioCtx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-6, audioCtx.currentTime);
    compressor.knee.setValueAtTime(14, audioCtx.currentTime);
    compressor.ratio.setValueAtTime(3.5, audioCtx.currentTime);
    compressor.attack.setValueAtTime(0.005, audioCtx.currentTime);
    compressor.release.setValueAtTime(0.14, audioCtx.currentTime);

    // Warm lowpass on the SFX bus rolls off harsh >4.2kHz digital edge while keeping SFX clear & punchy
    const sfxWarmFilter = audioCtx.createBiquadFilter();
    sfxWarmFilter.type = 'lowpass';
    sfxWarmFilter.frequency.setValueAtTime(4200, audioCtx.currentTime);
    sfxWarmFilter.Q.setValueAtTime(0.55, audioCtx.currentTime);

    masterGain = audioCtx.createGain();
    masterGain.gain.setValueAtTime(computeSfxGain(audioSettings), audioCtx.currentTime);
    masterGain.connect(sfxWarmFilter);
    sfxWarmFilter.connect(compressor);

    // Warm music bus with subtle room echo
    musicBus = audioCtx.createGain();
    musicBus.gain.setValueAtTime(1.0, audioCtx.currentTime);

    musicDuckGain = audioCtx.createGain();
    musicDuckGain.gain.setValueAtTime(1.0, audioCtx.currentTime);

    musicGain = audioCtx.createGain();
    musicGain.gain.setValueAtTime(0.0001, audioCtx.currentTime);

    const dryGain = audioCtx.createGain();
    dryGain.gain.setValueAtTime(0.84, audioCtx.currentTime);

    const delay = audioCtx.createDelay(1.0);
    delay.delayTime.setValueAtTime(0.28, audioCtx.currentTime);

    const echoFilter = audioCtx.createBiquadFilter();
    echoFilter.type = 'lowpass';
    echoFilter.frequency.setValueAtTime(1350, audioCtx.currentTime);

    const feedback = audioCtx.createGain();
    feedback.gain.setValueAtTime(0.2, audioCtx.currentTime);

    const wetGain = audioCtx.createGain();
    wetGain.gain.setValueAtTime(0.22, audioCtx.currentTime);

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

/** Generates warm, pink-tinted velvet noise (avoids harsh white-noise high-frequency hiss). */
export const getNoiseBuffer = (ctx: AudioContext): AudioBuffer => {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) {
    return noiseBuffer;
  }
  const length = Math.floor(ctx.sampleRate * 0.4);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let prev = 0;
  for (let i = 0; i < length; i += 1) {
    const white = Math.random() * 2 - 1;
    prev = 0.64 * prev + 0.36 * white;
    data[i] = prev * 1.45;
  }
  noiseBuffer = buffer;
  return buffer;
};

/** Smoothly ducks BGM during big game moments (six, capture, home, win). */
export const duckMusic = (holdSeconds = 0.6, targetLevel = 0.48) => {
  if (!audioCtx || !musicDuckGain || !musicActiveFlag) return;
  const now = audioCtx.currentTime;
  musicDuckGain.gain.cancelScheduledValues(now);
  musicDuckGain.gain.setValueAtTime(Math.max(0.05, musicDuckGain.gain.value), now);
  musicDuckGain.gain.linearRampToValueAtTime(targetLevel, now + 0.06);
  musicDuckGain.gain.setValueAtTime(targetLevel, now + holdSeconds);
  musicDuckGain.gain.linearRampToValueAtTime(1.0, now + holdSeconds + 0.5);
};

const getCategoryAudio = (category: SfxCategory): { ctx: AudioContext; out: GainNode } | null => {
  const settings = getAudioSettingsRef();
  if (!settings.master || !settings[category]) return null;
  const nodes = ensureAudioNodes();
  return nodes ? { ctx: nodes.ctx, out: nodes.out } : null;
};

export const tone = (
  category: SfxCategory,
  freq: number,
  duration: number,
  type: OscillatorType = 'sine',
  gainPeak = 0.05,
  delay = 0,
  endFreq?: number,
) => {
  const audio = getCategoryAudio(category);
  if (!audio) return;
  const { ctx, out } = audio;
  const now = ctx.currentTime + delay;
  const attack = Math.min(0.02, Math.max(0.007, duration * 0.22));

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(24, endFreq), now + duration);
  }

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(gainPeak, now + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(gain);
  gain.connect(out);
  osc.start(now);
  osc.stop(now + duration + 0.025);
};

export const noiseBurst = (
  category: SfxCategory,
  duration: number,
  filterFreq: number,
  q: number,
  gainPeak: number,
  delay = 0,
) => {
  const audio = getCategoryAudio(category);
  if (!audio) return;
  const { ctx, out } = audio;
  const now = ctx.currentTime + delay;
  const attack = Math.min(0.01, Math.max(0.005, duration * 0.2));

  const src = ctx.createBufferSource();
  src.buffer = getNoiseBuffer(ctx);

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(filterFreq, now);
  filter.Q.setValueAtTime(q, now);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(gainPeak, now + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(out);
  src.start(now);
  src.stop(now + duration + 0.02);
};

export const sweptNoiseBurst = (
  category: SfxCategory,
  duration: number,
  startFilterFreq: number,
  endFilterFreq: number,
  q: number,
  gainPeak: number,
  delay = 0,
) => {
  const audio = getCategoryAudio(category);
  if (!audio) return;
  const { ctx, out } = audio;
  const now = ctx.currentTime + delay;

  const src = ctx.createBufferSource();
  src.buffer = getNoiseBuffer(ctx);
  src.loop = true;

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(Math.max(40, startFilterFreq), now);
  filter.frequency.exponentialRampToValueAtTime(Math.max(40, endFilterFreq), now + duration);
  filter.Q.setValueAtTime(q, now);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(gainPeak, now + Math.min(0.055, duration * 0.2));
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(out);
  src.start(now);
  src.stop(now + duration + 0.025);
};
