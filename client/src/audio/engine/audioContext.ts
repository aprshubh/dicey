export interface AudioGraphNodes {
  ctx: AudioContext;
  out: GainNode;
  musicIn: GainNode;
  musicOut: GainNode;
  duck: GainNode;
}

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

export const getNoiseBuffer = (ctx: AudioContext): AudioBuffer => {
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

/** Smoothly ducks BGM during big game moments (six, capture, home, win). */
export const duckMusic = (holdSeconds = 0.65, targetLevel = 0.36) => {
  if (!audioCtx || !musicDuckGain || !musicActiveFlag) return;
  const now = audioCtx.currentTime;
  musicDuckGain.gain.cancelScheduledValues(now);
  musicDuckGain.gain.setValueAtTime(Math.max(0.05, musicDuckGain.gain.value), now);
  musicDuckGain.gain.linearRampToValueAtTime(targetLevel, now + 0.05);
  musicDuckGain.gain.setValueAtTime(targetLevel, now + holdSeconds);
  musicDuckGain.gain.linearRampToValueAtTime(1.0, now + holdSeconds + 0.45);
};
