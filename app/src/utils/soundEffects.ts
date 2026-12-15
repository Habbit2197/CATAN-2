/**
 * Procedural Web Audio synthesizer and safe haptic feedback engine.
 * Zero external audio assets required.
 */

const MUTE_STORAGE_KEY = 'catan-audio-muted-v1';

interface WebkitWindow {
  readonly AudioContext?: typeof AudioContext;
  readonly webkitAudioContext?: typeof AudioContext;
}

let audioCtx: AudioContext | null = null;
let noiseBuffer: AudioBuffer | null = null;
let mutedState = readInitialMuted();

function readInitialMuted(): boolean {
  try {
    if (typeof window === 'undefined') return false;
    return window.localStorage.getItem(MUTE_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function isSoundMuted(): boolean {
  return mutedState;
}

export function setSoundMuted(muted: boolean): void {
  mutedState = muted;
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(MUTE_STORAGE_KEY, String(muted));
    }
  } catch {
    // Ignore storage restriction
  }
}

export function toggleSoundMuted(): boolean {
  const next = !mutedState;
  setSoundMuted(next);
  return next;
}

export function triggerHaptic(pattern: number | readonly number[]): void {
  try {
    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.vibrate === 'function'
    ) {
      navigator.vibrate(typeof pattern === 'number' ? pattern : [...pattern]);
    }
  } catch {
    // Ignore unsupported or restricted vibration API
  }
}

function getAudioContext(): AudioContext | null {
  if (mutedState || typeof window === 'undefined') {
    return null;
  }
  if (!audioCtx) {
    const win = window as unknown as WebkitWindow;
    const Ctor = win.AudioContext ?? win.webkitAudioContext;
    if (!Ctor) {
      return null;
    }
    audioCtx = new Ctor();
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) {
    return noiseBuffer;
  }
  const length = Math.floor(ctx.sampleRate * 0.6);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseBuffer = buffer;
  return buffer;
}

function scheduleWoodTap(
  ctx: AudioContext,
  startTime: number,
  pitchHz: number,
  volume: number,
): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const filter = ctx.createBiquadFilter();

  osc.type = 'triangle';
  osc.frequency.setValueAtTime(pitchHz * 1.35, startTime);
  osc.frequency.exponentialRampToValueAtTime(pitchHz * 0.65, startTime + 0.045);

  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(pitchHz * 2.1, startTime);
  filter.Q.setValueAtTime(2.5, startTime);

  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.linearRampToValueAtTime(volume, startTime + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.065);

  osc.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);

  osc.start(startTime);
  osc.stop(startTime + 0.07);

  // Subtle wooden click transient
  const noise = ctx.createBufferSource();
  noise.buffer = getNoiseBuffer(ctx);
  const nFilter = ctx.createBiquadFilter();
  nFilter.type = 'bandpass';
  nFilter.frequency.setValueAtTime(1600, startTime);
  nFilter.Q.setValueAtTime(1.8, startTime);

  const nGain = ctx.createGain();
  nGain.gain.setValueAtTime(volume * 0.45, startTime);
  nGain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.025);

  noise.connect(nFilter);
  nFilter.connect(nGain);
  nGain.connect(ctx.destination);

  noise.start(startTime);
  noise.stop(startTime + 0.03);
}

function scheduleTone(
  ctx: AudioContext,
  startTime: number,
  freqHz: number,
  durationSec: number,
  volume: number,
  type: OscillatorType = 'triangle',
): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freqHz, startTime);

  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.linearRampToValueAtTime(volume, startTime + 0.014);
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(startTime);
  osc.stop(startTime + durationSec + 0.02);
}

/** Realistic wooden tabletop dice rattle and settle. */
export function playDiceRoll(): void {
  triggerHaptic([16, 28, 16, 26, 28]);
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const offsets = [0, 0.055, 0.11, 0.175, 0.25, 0.34, 0.42];
  const pitches = [290, 360, 250, 330, 275, 225, 200];
  const volumes = [0.16, 0.14, 0.17, 0.13, 0.15, 0.12, 0.18];

  offsets.forEach((offset, idx) => {
    scheduleWoodTap(ctx, now + offset, pitches[idx], volumes[idx]);
  });
}

/** Crisp parchment card deal / 3D flip swoosh. */
export function playCardFlip(): void {
  triggerHaptic(10);
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const noise = ctx.createBufferSource();
  noise.buffer = getNoiseBuffer(ctx);

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(1400, now);
  filter.frequency.exponentialRampToValueAtTime(3400, now + 0.09);
  filter.Q.setValueAtTime(1.4, now);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(0.14, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);

  noise.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);

  noise.start(now);
  noise.stop(now + 0.13);
}

/** Maritime route placement: timber knock + soft wave crest. */
export function playBuildRoad(): void {
  triggerHaptic(22);
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  scheduleWoodTap(ctx, now, 210, 0.22);
  scheduleTone(ctx, now + 0.04, 330, 0.14, 0.08, 'sine');
}

/** Port settlement construction: double mallet knock + harbor chime. */
export function playBuildPort(): void {
  triggerHaptic([24, 32, 26]);
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  scheduleWoodTap(ctx, now, 195, 0.22);
  scheduleWoodTap(ctx, now + 0.08, 245, 0.2);
  scheduleTone(ctx, now + 0.11, 523.25, 0.22, 0.09, 'triangle');
  scheduleTone(ctx, now + 0.18, 659.25, 0.28, 0.09, 'triangle');
}

/** Citadel upgrade: deep stone thud + brass harmonic chord. */
export function playBuildCitadel(): void {
  triggerHaptic([32, 36, 44]);
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  scheduleWoodTap(ctx, now, 130, 0.28);
  scheduleTone(ctx, now + 0.05, 392.0, 0.34, 0.1, 'triangle');
  scheduleTone(ctx, now + 0.11, 493.88, 0.34, 0.09, 'triangle');
  scheduleTone(ctx, now + 0.17, 587.33, 0.38, 0.1, 'triangle');
  scheduleTone(ctx, now + 0.23, 783.99, 0.45, 0.11, 'sine');
}

/** Corsair activation: dramatic low naval horn + tense minor sting. */
export function playCorsairAlert(): void {
  triggerHaptic([30, 25, 45]);
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();

  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(146.83, now); // D3
  osc.frequency.linearRampToValueAtTime(138.59, now + 0.38);

  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(480, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(0.14, now + 0.05);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.44);

  osc.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + 0.46);

  scheduleTone(ctx, now + 0.08, 311.13, 0.28, 0.07, 'triangle'); // Eb4
}

/** Trade confirmation (bank, ports, or tide tokens): crisp coin chime. */
export function playTradeConfirm(): void {
  triggerHaptic([16, 22, 18]);
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  scheduleTone(ctx, now, 659.25, 0.16, 0.09, 'sine');
  scheduleTone(ctx, now + 0.07, 880.0, 0.22, 0.09, 'sine');
  scheduleTone(ctx, now + 0.14, 1174.66, 0.26, 0.08, 'triangle');
}

/** Victory fanfare chord sequence. */
export function playVictoryFanfare(): void {
  triggerHaptic([40, 45, 40, 45, 90]);
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((freq, idx) => {
    scheduleTone(ctx, now + idx * 0.11, freq, 0.45, 0.11, 'triangle');
  });
}
