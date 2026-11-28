import { getNoiseBuffer } from '../engine/audioContext.js';

export const playMusicBass = (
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
  filter.frequency.setValueAtTime(340, time);
  filter.frequency.exponentialRampToValueAtTime(160, time + dur);

  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.linearRampToValueAtTime(0.048, time + 0.018);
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

export const playMusicChord = (
  ctx: AudioContext,
  dest: AudioNode,
  chord: readonly number[],
  time: number,
  dur: number,
) => {
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(980, time);
  filter.connect(dest);

  chord.forEach((freq) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(0.016, time + 0.24);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc.connect(gain);
    gain.connect(filter);
    osc.start(time);
    osc.stop(time + dur + 0.06);
  });
};

export const playMusicLead = (ctx: AudioContext, dest: AudioNode, freq: number, time: number) => {
  const osc = ctx.createOscillator();
  const harmonic = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();
  const harmGain = ctx.createGain();

  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(2200, time);
  filter.frequency.exponentialRampToValueAtTime(750, time + 0.36);

  osc.type = 'triangle';
  osc.frequency.setValueAtTime(freq, time);

  harmonic.type = 'sine';
  harmonic.frequency.setValueAtTime(freq * 2, time);

  const decay = 0.44;
  const peak = 0.032;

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

export const playMusicPercussion = (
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
};
