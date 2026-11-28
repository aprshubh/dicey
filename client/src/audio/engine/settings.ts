export interface AudioSettings {
  master: boolean;
  dice: boolean;
  pieceMove: boolean;
  touch: boolean;
  chat: boolean;
  music: boolean;
}

export type SfxCategory = keyof Omit<AudioSettings, 'master' | 'music'>;

const LEGACY_SOUND_STORAGE_KEY = 'dicey:sound';
const AUDIO_SETTINGS_STORAGE_KEY = 'dicey:audio-settings';

export const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  master: true,
  dice: true,
  pieceMove: true,
  touch: true,
  chat: true,
  music: true,
};

export type AudioSettingsListener = (settings: AudioSettings) => void;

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

export const getAudioSettings = (): AudioSettings => ({ ...audioSettings });

export const getAudioSettingsRef = (): Readonly<AudioSettings> => audioSettings;

export const updateAudioSettings = (partial: Partial<AudioSettings>): AudioSettings => {
  audioSettings = { ...audioSettings, ...partial };
  persistAudioSettings();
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
