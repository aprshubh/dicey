let audioCtx: AudioContext | null = null;
let soundEnabled = true;

const getCtx = (): AudioContext | null => {
  if (!soundEnabled || typeof window === 'undefined') return null;
  const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx) {
    audioCtx = new Ctor();
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume();
  }
  return audioCtx;
};

export const setSoundEnabled = (enabled: boolean) => {
  soundEnabled = enabled;
};

export const isSoundEnabled = (): boolean => soundEnabled;

const tone = (
  freq: number,
  duration: number,
  type: OscillatorType = 'sine',
  gainPeak = 0.08,
  delay = 0
) => {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
};

export const soundFx = {
  click() {
    tone(520, 0.045, 'triangle', 0.05);
  },

  diceRoll() {
    const freqs = [240, 310, 270, 360, 290, 420];
    freqs.forEach((f, i) => {
      tone(f, 0.045, 'triangle', 0.055, i * 0.048);
    });
  },

  step(stepIndex = 0) {
    const base = 420 + Math.min(stepIndex, 6) * 32;
    tone(base, 0.055, 'sine', 0.065);
  },

  six() {
    tone(523.25, 0.09, 'triangle', 0.075, 0);
    tone(659.25, 0.11, 'triangle', 0.08, 0.07);
    tone(783.99, 0.16, 'triangle', 0.085, 0.14);
  },

  capture() {
    tone(320, 0.09, 'sawtooth', 0.06, 0);
    tone(190, 0.18, 'triangle', 0.09, 0.06);
  },

  safe() {
    tone(587.33, 0.08, 'sine', 0.06, 0);
    tone(880, 0.14, 'sine', 0.06, 0.06);
  },

  home() {
    tone(523.25, 0.1, 'triangle', 0.08, 0);
    tone(659.25, 0.1, 'triangle', 0.08, 0.08);
    tone(783.99, 0.12, 'triangle', 0.08, 0.16);
    tone(1046.5, 0.24, 'triangle', 0.09, 0.24);
  },

  win() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5];
    const delays = [0, 0.1, 0.2, 0.3, 0.45, 0.56];
    notes.forEach((n, idx) => {
      tone(n, idx === notes.length - 1 ? 0.45 : 0.12, 'triangle', 0.09, delays[idx]);
    });
  },
};
