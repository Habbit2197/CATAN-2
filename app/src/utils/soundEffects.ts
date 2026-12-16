/**
 * Procedural Web Audio synthesizer and safe haptic feedback engine.
 * Zero external audio assets required.
 *
 * Signal chain: every voice -> its channel (ambience or effects, each with its
 * own volume) -> master GainNode (0.5) -> DynamicsCompressor -> destination, so
 * overlapping effects never clip. Sounds respect the mute flag; haptics always
 * fire (they are tactile feedback, not audio).
 */

import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { getMusicNotes, STEP_SECONDS, STEPS_PER_BAR } from './adaptiveMusic.ts';
import type { MusicNote, MusicTension } from './adaptiveMusic.ts';
import { parseVolumes, volumeToGain } from './soundVolume.ts';
import type { SoundChannel, SoundVolumes } from './soundVolume.ts';

const MUTE_STORAGE_KEY = 'catan-audio-muted-v1';
const VOLUME_STORAGE_KEY = 'catan-audio-volume-v1';
const MASTER_VOLUME = 0.5;
const NOISE_BUFFER_SEC = 0.8;

interface WebkitWindow {
  readonly AudioContext?: typeof AudioContext;
  readonly webkitAudioContext?: typeof AudioContext;
}

let audioCtx: AudioContext | null = null;
let channels: Readonly<Record<SoundChannel, GainNode>> | null = null;
let noiseBuffer: AudioBuffer | null = null;
let nativeHaptics: boolean | null = null;
let mutedState = readInitialMuted();
let volumes = readInitialVolumes();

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
  if (muted) {
    stopOceanAmbience();
    silenceMusic();
  } else {
    startOceanAmbience();
  }
}

export function toggleSoundMuted(): boolean {
  const next = !mutedState;
  setSoundMuted(next);
  return next;
}

function readInitialVolumes(): SoundVolumes {
  try {
    return parseVolumes(
      typeof window === 'undefined' ? null : window.localStorage.getItem(VOLUME_STORAGE_KEY),
    );
  } catch {
    return parseVolumes(null);
  }
}

/** From 0 to 1. */
export function getSoundVolume(channel: SoundChannel): number {
  return volumes[channel];
}

/** Heard at once, even in notes already playing, and remembered on this device. */
export function setSoundVolume(channel: SoundChannel, volume: number): void {
  volumes = { ...volumes, [channel]: volume };
  if (channels && audioCtx) {
    channels[channel].gain.setTargetAtTime(volumeToGain(volume), audioCtx.currentTime, 0.03);
  }
  try {
    window.localStorage.setItem(VOLUME_STORAGE_KEY, JSON.stringify(volumes));
  } catch {
    // Ignore storage restriction
  }
}

// ---------------------------------------------------------------------------
// Haptics
// ---------------------------------------------------------------------------

function isNativeHaptics(): boolean {
  if (nativeHaptics === null) {
    try {
      nativeHaptics = Capacitor.isNativePlatform();
    } catch {
      nativeHaptics = false;
    }
  }
  return nativeHaptics;
}

/** Fire-and-forget a plugin call: swallows sync throws and async rejections. */
function fireAndForget(call: () => Promise<unknown>): void {
  try {
    void call().catch(() => {});
  } catch {
    // Plugin unavailable on this platform
  }
}

function webVibrate(pattern: number | readonly number[]): void {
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

function nativeImpact(style: ImpactStyle): void {
  fireAndForget(() => Haptics.impact({ style }));
}

function styleForDuration(ms: number): ImpactStyle {
  if (ms <= 14) return ImpactStyle.Light;
  if (ms <= 30) return ImpactStyle.Medium;
  return ImpactStyle.Heavy;
}

/** Single impact natively; short vibration pulse on web. */
function hapticImpact(style: ImpactStyle, webMs: number): void {
  if (isNativeHaptics()) {
    nativeImpact(style);
  } else {
    webVibrate(webMs);
  }
}

/** Timed impact sequence natively; vibration pattern on web. */
function hapticSequence(
  steps: readonly (readonly [delayMs: number, style: ImpactStyle])[],
  webPattern: readonly number[],
): void {
  if (!isNativeHaptics()) {
    webVibrate(webPattern);
    return;
  }
  steps.forEach(([delayMs, style]) => {
    if (delayMs <= 0) {
      nativeImpact(style);
    } else {
      setTimeout(() => nativeImpact(style), delayMs);
    }
  });
}

/** System notification haptic natively; vibration pattern on web. */
function hapticNotify(
  type: NotificationType,
  webPattern: number | readonly number[],
): void {
  if (isNativeHaptics()) {
    fireAndForget(() => Haptics.notification({ type }));
  } else {
    webVibrate(webPattern);
  }
}

/**
 * Generic haptic using a navigator.vibrate-style pattern
 * ([vibrate, pause, vibrate, ...]). Natively, each vibrate segment becomes
 * an impact whose strength scales with the segment length.
 */
export function triggerHaptic(pattern: number | readonly number[]): void {
  try {
    const segments = typeof pattern === 'number' ? [pattern] : pattern;
    if (!isNativeHaptics()) {
      webVibrate(pattern);
      return;
    }
    const steps: [number, ImpactStyle][] = [];
    let elapsed = 0;
    // Cap to a handful of impacts so long patterns never feel buzzy
    for (let i = 0; i < segments.length && steps.length < 6; i++) {
      const ms = Math.max(0, segments[i]);
      if (i % 2 === 0 && ms > 0) {
        steps.push([elapsed, styleForDuration(ms)]);
      }
      elapsed += ms;
    }
    hapticSequence(steps, []);
  } catch {
    // Never let feedback break gameplay
  }
}

// ---------------------------------------------------------------------------
// Audio graph
// ---------------------------------------------------------------------------

function getAudioContext(): AudioContext | null {
  // A hidden page stays silent: bots keep playing but must not wake the audio up
  if (mutedState || typeof window === 'undefined' || document.hidden) {
    return null;
  }
  try {
    if (!audioCtx) {
      const win = window as unknown as WebkitWindow;
      const Ctor = win.AudioContext ?? win.webkitAudioContext;
      if (!Ctor) {
        return null;
      }
      const ctx = new Ctor();

      // Gentle bus compression keeps stacked effects from clipping
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -18;
      compressor.knee.value = 12;
      compressor.ratio.value = 3;
      compressor.attack.value = 0.003;
      compressor.release.value = 0.25;

      const master = ctx.createGain();
      master.gain.value = MASTER_VOLUME;
      master.connect(compressor);
      compressor.connect(ctx.destination);

      const createChannel = (channel: SoundChannel): GainNode => {
        const gain = ctx.createGain();
        gain.gain.value = volumeToGain(volumes[channel]);
        gain.connect(master);
        return gain;
      };

      audioCtx = ctx;
      channels = { ambience: createChannel('ambience'), effects: createChannel('effects') };
    }
    if (audioCtx.state !== 'running') {
      void audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  } catch {
    return null;
  }
}

/** Channel input; every voice connects here instead of ctx.destination. */
function out(ctx: AudioContext, channel: SoundChannel = 'effects'): AudioNode {
  return channels?.[channel] ?? ctx.destination;
}

/** Disconnect a voice's nodes once its source has finished. */
function releaseOnEnd(
  source: AudioScheduledSourceNode,
  ...nodes: AudioNode[]
): void {
  source.onended = () => {
    try {
      source.disconnect();
      nodes.forEach((node) => node.disconnect());
    } catch {
      // Already disconnected
    }
  };
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) {
    return noiseBuffer;
  }
  const length = Math.floor(ctx.sampleRate * NOISE_BUFFER_SEC);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseBuffer = buffer;
  return buffer;
}

// ---------------------------------------------------------------------------
// Ocean ambience: two looped noise layers whose volume swells like surf
// ---------------------------------------------------------------------------

/** Far below the effects: a sea to play by, not to listen to. */
const AMBIENCE_VOLUME = 0.125;
/** Everything the sea says goes through here, which takes the hiss out of the foam. */
const AMBIENCE_LOWPASS_HZ = 320;
const AMBIENCE_BUFFER_SEC = 6;

interface OceanAmbience {
  readonly gain: GainNode;
  readonly softener: BiquadFilterNode;
  readonly sources: readonly AudioScheduledSourceNode[];
}

let ambience: OceanAmbience | null = null;

/** One surf layer: noise -> filter -> gain modulated by a slow sine. */
function createSurfLayer(
  ctx: AudioContext,
  buffer: AudioBuffer,
  destination: AudioNode,
  opts: {
    readonly filter: BiquadFilterType;
    readonly freqHz: number;
    readonly volume: number;
    readonly swellSec: number;
  },
): AudioScheduledSourceNode[] {
  const noise = ctx.createBufferSource();
  noise.buffer = buffer;
  noise.loop = true;

  const filter = ctx.createBiquadFilter();
  filter.type = opts.filter;
  filter.frequency.value = opts.freqHz;
  filter.Q.value = 0.5;

  const gain = ctx.createGain();
  gain.gain.value = opts.volume * 0.6;

  const swell = ctx.createOscillator();
  swell.frequency.value = 1 / opts.swellSec;
  const swellDepth = ctx.createGain();
  swellDepth.gain.value = opts.volume * 0.4;

  swell.connect(swellDepth);
  swellDepth.connect(gain.gain);
  noise.connect(filter);
  filter.connect(gain);
  gain.connect(destination);

  noise.start(0, Math.random() * AMBIENCE_BUFFER_SEC);
  swell.start();
  return [noise, swell];
}

/** Starts the sea loop (no-op while muted or already playing). */
function startOceanAmbience(): void {
  if (ambience) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const length = Math.floor(ctx.sampleRate * AMBIENCE_BUFFER_SEC);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(AMBIENCE_VOLUME, ctx.currentTime + 2.5);

    const softener = ctx.createBiquadFilter();
    softener.type = 'lowpass';
    softener.frequency.value = AMBIENCE_LOWPASS_HZ;
    softener.Q.value = 0.5;
    gain.connect(softener);
    softener.connect(out(ctx, 'ambience'));

    ambience = {
      gain,
      softener,
      sources: [
        // Deep water
        ...createSurfLayer(ctx, buffer, gain, {
          filter: 'lowpass',
          freqHz: 320,
          volume: 0.7,
          swellSec: 9,
        }),
        // Foam on the shore, out of phase with the deep layer
        ...createSurfLayer(ctx, buffer, gain, {
          filter: 'bandpass',
          freqHz: 950,
          volume: 0.3,
          swellSec: 13,
        }),
      ],
    };
  } catch {
    // Ambience is decorative: never let it break the game
  }
}

function stopOceanAmbience(): void {
  if (!ambience || !audioCtx) return;
  const { gain, softener, sources } = ambience;
  ambience = null;
  const now = audioCtx.currentTime;
  gain.gain.cancelScheduledValues(now);
  gain.gain.setTargetAtTime(0, now, 0.06);
  sources.forEach((source) => source.stop(now + 0.4));
  sources[0].onended = () => {
    gain.disconnect();
    softener.disconnect();
  };
}

/**
 * Arms the ocean ambience: browsers only allow audio after a user gesture, so it
 * starts on the first tap or key press. Pauses with the page. Returns a cleanup.
 */
export function initOceanAmbience(): () => void {
  // iOS Safari only unlocks audio on touchend/click, not on pointerdown
  const gestures = ['touchend', 'click', 'keydown'] as const;
  const disarm = () => {
    gestures.forEach((type) => window.removeEventListener(type, unlock, true));
  };
  const unlock = () => {
    startOceanAmbience();
    // Keep listening until the context is really running
    if (ambience && audioCtx?.state === 'running') disarm();
  };
  const onVisibility = () => {
    if (!audioCtx) return;
    if (document.hidden) {
      void audioCtx.suspend().catch(() => {});
    } else if (!mutedState) {
      void audioCtx.resume().catch(() => {});
    }
  };

  gestures.forEach((type) => window.addEventListener(type, unlock, true));
  document.addEventListener('visibilitychange', onVisibility);
  return () => {
    disarm();
    document.removeEventListener('visibilitychange', onVisibility);
    stopOceanAmbience();
  };
}

interface NoiseOptions {
  readonly filter: BiquadFilterType;
  readonly freqHz: number;
  readonly freqEndHz?: number;
  readonly q?: number;
  readonly volume: number;
  readonly attackSec?: number;
  readonly durationSec: number;
  /** The effects channel unless told otherwise. */
  readonly destination?: AudioNode;
}

/** Filtered noise burst (knocks, swishes, whooshes). */
function scheduleNoise(
  ctx: AudioContext,
  startTime: number,
  opts: NoiseOptions,
): void {
  const noise = ctx.createBufferSource();
  noise.buffer = getNoiseBuffer(ctx);
  noise.loop = true;

  const filter = ctx.createBiquadFilter();
  filter.type = opts.filter;
  filter.frequency.setValueAtTime(opts.freqHz, startTime);
  if (opts.freqEndHz) {
    filter.frequency.exponentialRampToValueAtTime(
      opts.freqEndHz,
      startTime + opts.durationSec,
    );
  }
  filter.Q.setValueAtTime(opts.q ?? 1, startTime);

  const attack = opts.attackSec ?? 0.002;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.linearRampToValueAtTime(opts.volume, startTime + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + opts.durationSec);

  noise.connect(filter);
  filter.connect(gain);
  gain.connect(opts.destination ?? out(ctx));
  releaseOnEnd(noise, filter, gain);

  // Random read offset so repeated bursts never sound identical
  noise.start(startTime, Math.random() * NOISE_BUFFER_SEC * 0.9);
  noise.stop(startTime + opts.durationSec + 0.02);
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
  gain.connect(out(ctx));
  releaseOnEnd(osc, filter, gain);

  osc.start(startTime);
  osc.stop(startTime + 0.07);

  // Subtle wooden click transient
  scheduleNoise(ctx, startTime, {
    filter: 'bandpass',
    freqHz: 1600 + Math.random() * 500,
    q: 1.8,
    volume: volume * 0.45,
    attackSec: 0.001,
    durationSec: 0.025,
  });
}

/** Low sine "body" with a pitch drop: the weight of a piece landing. */
function scheduleThump(
  ctx: AudioContext,
  startTime: number,
  freqHz: number,
  volume: number,
  durationSec: number,
  destination: AudioNode = out(ctx),
): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = 'sine';
  osc.frequency.setValueAtTime(freqHz, startTime);
  osc.frequency.exponentialRampToValueAtTime(freqHz * 0.6, startTime + durationSec);

  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.linearRampToValueAtTime(volume, startTime + 0.005);
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec);

  osc.connect(gain);
  gain.connect(destination);
  releaseOnEnd(osc, gain);

  osc.start(startTime);
  osc.stop(startTime + durationSec + 0.02);
}

interface ToneOptions {
  readonly destination?: AudioNode;
  readonly attackSec?: number;
  readonly freqEndHz?: number;
  readonly lowpassHz?: number;
}

function scheduleTone(
  ctx: AudioContext,
  startTime: number,
  freqHz: number,
  durationSec: number,
  volume: number,
  type: OscillatorType = 'triangle',
  opts: ToneOptions = {},
): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freqHz, startTime);
  if (opts.freqEndHz) {
    osc.frequency.exponentialRampToValueAtTime(
      opts.freqEndHz,
      startTime + durationSec,
    );
  }

  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.linearRampToValueAtTime(volume, startTime + (opts.attackSec ?? 0.014));
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec);

  let head: AudioNode = osc;
  if (opts.lowpassHz) {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(opts.lowpassHz, startTime);
    filter.Q.setValueAtTime(0.7, startTime);
    osc.connect(filter);
    head = filter;
    releaseOnEnd(osc, filter, gain);
  } else {
    releaseOnEnd(osc, gain);
  }
  head.connect(gain);
  gain.connect(opts.destination ?? out(ctx));

  osc.start(startTime);
  osc.stop(startTime + durationSec + 0.02);
}

/** Inharmonic sine partials: struck bell / chime. */
function scheduleBell(
  ctx: AudioContext,
  startTime: number,
  freqHz: number,
  volume: number,
  durationSec: number,
): void {
  const partials: readonly (readonly [ratio: number, amp: number])[] = [
    [1, 1],
    [2.0, 0.42],
    [2.76, 0.26],
    [5.4, 0.1],
  ];
  partials.forEach(([ratio, amp]) => {
    // Higher partials die away faster, like real metal
    scheduleTone(
      ctx,
      startTime,
      freqHz * ratio,
      durationSec / Math.sqrt(ratio),
      volume * amp,
      'sine',
      { attackSec: 0.003 },
    );
  });
}

/** Soft brass voice: detuned saws through an opening low-pass filter. */
function scheduleBrass(
  ctx: AudioContext,
  startTime: number,
  freqHz: number,
  durationSec: number,
  volume: number,
): void {
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.Q.setValueAtTime(0.8, startTime);
  filter.frequency.setValueAtTime(freqHz * 1.2, startTime);
  filter.frequency.linearRampToValueAtTime(freqHz * 4, startTime + 0.06);
  filter.frequency.exponentialRampToValueAtTime(
    freqHz * 2,
    startTime + durationSec,
  );

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.linearRampToValueAtTime(volume, startTime + 0.035);
  gain.gain.exponentialRampToValueAtTime(volume * 0.6, startTime + durationSec * 0.6);
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec);

  filter.connect(gain);
  gain.connect(out(ctx));

  [-6, 6].forEach((cents, idx) => {
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freqHz, startTime);
    osc.detune.setValueAtTime(cents, startTime);
    osc.connect(filter);
    if (idx === 0) {
      releaseOnEnd(osc, filter, gain);
    } else {
      releaseOnEnd(osc);
    }
    osc.start(startTime);
    osc.stop(startTime + durationSec + 0.02);
  });
}

/** Heavy stone/clay clack with low body. */
function scheduleStoneClack(
  ctx: AudioContext,
  startTime: number,
  volume: number,
): void {
  scheduleNoise(ctx, startTime, {
    filter: 'bandpass',
    freqHz: 2400 + Math.random() * 400,
    q: 1.3,
    volume: volume * 0.8,
    attackSec: 0.001,
    durationSec: 0.03,
  });
  // Tiny secondary bounce
  scheduleNoise(ctx, startTime + 0.014, {
    filter: 'bandpass',
    freqHz: 1700,
    q: 1.6,
    volume: volume * 0.35,
    attackSec: 0.001,
    durationSec: 0.025,
  });
  scheduleNoise(ctx, startTime, {
    filter: 'lowpass',
    freqHz: 500,
    q: 0.7,
    volume: volume * 0.6,
    attackSec: 0.002,
    durationSec: 0.09,
  });
  scheduleThump(ctx, startTime, 95, volume * 0.9, 0.16);
}

// ---------------------------------------------------------------------------
// Adaptive music: a small sequencer for the score in adaptiveMusic.ts
// ---------------------------------------------------------------------------

/** Under the effects, so that dice and coins always come through. */
const MUSIC_VOLUME = 0.6;
const MUSIC_FADE_IN_SEC = 4;
/** Notes are booked this far ahead, and the clock looks for more every MUSIC_TICK_MS. */
const MUSIC_LOOKAHEAD_SEC = 0.6;
const MUSIC_TICK_MS = 150;

/** What the match asks for; null outside one. */
let wantedTension: MusicTension | null = null;
/** What sounds now: it catches up at the start of each bar. */
let playedTension: MusicTension = 'exploration';
let musicBus: GainNode | null = null;
let musicTimer: ReturnType<typeof setInterval> | null = null;
let musicStep = 0;
let nextStepAt = 0;

function playMusicNote(
  ctx: AudioContext,
  destination: AudioNode,
  at: number,
  { voice, pitch = 0, steps, accent }: MusicNote,
): void {
  const freqHz = 440 * 2 ** ((pitch - 69) / 12);
  const durationSec = steps * STEP_SECONDS[playedTension];
  switch (voice) {
    case 'pad':
      // Outlasts its bar, so that each chord melts into the next
      scheduleTone(ctx, at, freqHz, durationSec * 1.5, 0.035, 'triangle', {
        attackSec: durationSec * 0.35,
        lowpassHz: 900,
        destination,
      });
      break;
    case 'lead':
      scheduleTone(ctx, at, freqHz, durationSec + 0.9, 0.06 * accent, 'sine', { attackSec: 0.03, destination });
      scheduleTone(ctx, at, freqHz * 2, durationSec * 0.6, 0.014 * accent, 'sine', { attackSec: 0.01, destination });
      break;
    case 'bass':
      scheduleTone(ctx, at, freqHz, durationSec, 0.1 * accent, 'triangle', {
        attackSec: 0.02,
        lowpassHz: 420,
        destination,
      });
      break;
    case 'ostinato':
      scheduleTone(ctx, at, freqHz, durationSec * 1.4, 0.034 * accent, 'triangle', {
        attackSec: 0.006,
        lowpassHz: 2200,
        destination,
      });
      break;
    case 'brass':
      scheduleTone(ctx, at, freqHz, durationSec, 0.04 * accent, 'sawtooth', {
        attackSec: 0.25,
        lowpassHz: 620,
        destination,
      });
      break;
    case 'pulse':
      scheduleThump(ctx, at, 82, 0.2 * accent, 0.2, destination);
      break;
    case 'shaker':
      scheduleNoise(ctx, at, {
        filter: 'highpass',
        freqHz: 5200,
        q: 0.6,
        volume: 0.02 * accent,
        attackSec: 0.012,
        durationSec: 0.07,
        destination,
      });
      break;
  }
}

function advanceMusic(): void {
  const ctx = audioCtx;
  // Waits for the gesture that unlocks the audio instead of asking for it: see initOceanAmbience
  if (!ctx || wantedTension === null || mutedState || document.hidden || ctx.state !== 'running') return;
  try {
    const now = ctx.currentTime;
    if (!musicBus) {
      musicBus = ctx.createGain();
      musicBus.gain.setValueAtTime(0, now);
      musicBus.gain.linearRampToValueAtTime(MUSIC_VOLUME, now + MUSIC_FADE_IN_SEC);
      musicBus.connect(out(ctx, 'ambience'));
      musicStep = 0;
      nextStepAt = now + 0.1;
    }
    // After a stall the missed notes are dropped, not played all at once
    if (nextStepAt < now) nextStepAt = now + 0.05;
    while (nextStepAt < now + MUSIC_LOOKAHEAD_SEC) {
      if (musicStep % STEPS_PER_BAR === 0) playedTension = wantedTension;
      for (const note of getMusicNotes(playedTension, musicStep)) {
        playMusicNote(ctx, musicBus, nextStepAt, note);
      }
      nextStepAt += STEP_SECONDS[playedTension];
      musicStep += 1;
    }
  } catch {
    // Music is decorative: never let it break the game
  }
}

/** Fades out whatever sounds, notes already booked included. */
function silenceMusic(fadeSec: number = 0.06): void {
  if (!musicBus || !audioCtx) return;
  const bus = musicBus;
  musicBus = null;
  const now = audioCtx.currentTime;
  const level = bus.gain.value;
  bus.gain.cancelScheduledValues(now);
  bus.gain.setValueAtTime(level, now);
  bus.gain.setTargetAtTime(0, now, fadeSec);
  // The longest pad already booked outlives the fade
  setTimeout(() => bus.disconnect(), 8000);
}

/** Follows the match: the new intensity comes in with the next bar. null ends the music. */
export function setMusicTension(tension: MusicTension | null): void {
  wantedTension = tension;
  if (tension === null) {
    if (musicTimer !== null) clearInterval(musicTimer);
    musicTimer = null;
    silenceMusic(0.6);
  } else {
    musicTimer ??= setInterval(advanceMusic, MUSIC_TICK_MS);
  }
}

// ---------------------------------------------------------------------------
// Public sound effects
// ---------------------------------------------------------------------------

/** Physical dice tumbling on a wooden table, then settling. */
export function playDiceRoll(): void {
  hapticSequence(
    [
      [0, ImpactStyle.Light],
      [110, ImpactStyle.Light],
      [230, ImpactStyle.Light],
      [420, ImpactStyle.Medium],
    ],
    [16, 28, 16, 26, 28],
  );
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;

  // Soft rolling rumble under the clicks
  scheduleNoise(ctx, now, {
    filter: 'lowpass',
    freqHz: 700,
    freqEndHz: 300,
    q: 0.6,
    volume: 0.05,
    attackSec: 0.02,
    durationSec: 0.38,
  });

  // Randomized clicks whose gaps widen and volume decays as dice slow down
  let t = 0;
  let idx = 0;
  while (t < 0.4) {
    const progress = t / 0.45;
    scheduleWoodTap(
      ctx,
      now + t,
      220 + Math.random() * 170,
      (0.26 - progress * 0.14) * (0.8 + Math.random() * 0.3),
    );
    t += 0.022 + Math.random() * 0.03 + idx * 0.007;
    idx += 1;
  }

  // Final settle: two dice coming to rest
  scheduleWoodTap(ctx, now + 0.42, 190, 0.2);
  scheduleWoodTap(ctx, now + 0.45, 165, 0.13);
  scheduleThump(ctx, now + 0.42, 120, 0.08, 0.08);
}

/** Crisp parchment card deal / 3D flip swoosh. */
export function playCardFlip(): void {
  triggerHaptic(10);
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  scheduleNoise(ctx, now, {
    filter: 'bandpass',
    freqHz: 1400,
    freqEndHz: 3400,
    q: 1.4,
    volume: 0.2,
    attackSec: 0.015,
    durationSec: 0.12,
  });
  // Faint papery snap at the end of the flip
  scheduleNoise(ctx, now + 0.09, {
    filter: 'highpass',
    freqHz: 3500,
    q: 0.7,
    volume: 0.06,
    attackSec: 0.001,
    durationSec: 0.018,
  });
}

/** Wooden piece set down on the board (road placed). */
export function playWoodPlace(): void {
  hapticImpact(ImpactStyle.Light, 14);
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  scheduleNoise(ctx, now, {
    filter: 'bandpass',
    freqHz: 1800,
    q: 2,
    volume: 0.18,
    attackSec: 0.001,
    durationSec: 0.028,
  });
  scheduleWoodTap(ctx, now, 230, 0.26);
  scheduleThump(ctx, now, 115, 0.16, 0.1);
}

/** Heavier stone/clay clack (settlement or city built). */
export function playStonePlace(): void {
  hapticImpact(ImpactStyle.Medium, 22);
  const ctx = getAudioContext();
  if (!ctx) return;

  scheduleStoneClack(ctx, ctx.currentTime, 0.3);
}

/** Stone clack followed by a small bright chime (city upgrade). */
export function playCityUpgrade(): void {
  hapticSequence(
    [
      [0, ImpactStyle.Heavy],
      [130, ImpactStyle.Light],
    ],
    [30, 90, 12],
  );
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  scheduleStoneClack(ctx, now, 0.34);
  scheduleBell(ctx, now + 0.12, 1318.51, 0.07, 0.6); // E6
  scheduleBell(ctx, now + 0.19, 1975.53, 0.045, 0.5); // B6
}

/** Soft coin / resource clinks, staggered ~60ms (resources arriving). */
export function playCoinGain(count: number = 1): void {
  hapticImpact(ImpactStyle.Light, 10);
  const ctx = getAudioContext();
  if (!ctx) return;

  const n = Math.max(1, Math.min(5, Math.floor(count) || 1));
  const now = ctx.currentTime;
  for (let i = 0; i < n; i++) {
    const t = now + i * 0.06 + Math.random() * 0.012;
    // Each successive clink slightly higher, with small random detune
    const base = 1900 * (1 + i * 0.045) * (0.97 + Math.random() * 0.06);
    const vol = 0.085 * (1 - i * 0.07);
    scheduleTone(ctx, t, base, 0.16, vol, 'sine', { attackSec: 0.002 });
    scheduleTone(ctx, t, base * 1.52, 0.1, vol * 0.45, 'sine', { attackSec: 0.002 });
    scheduleTone(ctx, t, base * 2.41, 0.06, vol * 0.25, 'sine', { attackSec: 0.002 });
    scheduleNoise(ctx, t, {
      filter: 'highpass',
      freqHz: 5000,
      q: 0.7,
      volume: vol * 0.5,
      attackSec: 0.001,
      durationSec: 0.012,
    });
  }
}

/** Soft descending whoosh (discarding or being robbed). */
export function playResourceLoss(): void {
  hapticImpact(ImpactStyle.Light, 16);
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  scheduleNoise(ctx, now, {
    filter: 'bandpass',
    freqHz: 1800,
    freqEndHz: 350,
    q: 0.9,
    volume: 0.16,
    attackSec: 0.06,
    durationSec: 0.34,
  });
  scheduleTone(ctx, now + 0.02, 440, 0.3, 0.035, 'sine', {
    attackSec: 0.04,
    freqEndHz: 233,
  });
}

/** Quick sneaky swish + pluck (robber steals a card). */
export function playSteal(): void {
  hapticSequence(
    [
      [0, ImpactStyle.Light],
      [110, ImpactStyle.Medium],
    ],
    [10, 90, 18],
  );
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  scheduleNoise(ctx, now, {
    filter: 'bandpass',
    freqHz: 900,
    freqEndHz: 4200,
    q: 1.6,
    volume: 0.15,
    attackSec: 0.03,
    durationSec: 0.12,
  });
  // Muted pizzicato pluck
  scheduleTone(ctx, now + 0.1, 587.33, 0.16, 0.1, 'triangle', {
    attackSec: 0.003,
    lowpassHz: 1400,
  });
  scheduleTone(ctx, now + 0.1, 293.66, 0.12, 0.05, 'sine', { attackSec: 0.003 });
}

/** Short 3-note brass fanfare (Longest Road / Largest Army gained). */
export function playTitleGained(): void {
  hapticNotify(NotificationType.Success, [18, 40, 18, 40, 30]);
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  scheduleBrass(ctx, now, 392.0, 0.14, 0.07); // G4
  scheduleBrass(ctx, now + 0.13, 523.25, 0.14, 0.07); // C5
  scheduleBrass(ctx, now + 0.26, 659.25, 0.5, 0.08); // E5
  scheduleBrass(ctx, now + 0.26, 392.0, 0.5, 0.04); // G4 support
  scheduleBell(ctx, now + 0.26, 1318.51, 0.025, 0.5);
}

/** Magical shimmer (captain ability triggered). */
export function playCaptainAbility(): void {
  hapticSequence(
    [
      [0, ImpactStyle.Light],
      [90, ImpactStyle.Light],
      [200, ImpactStyle.Medium],
    ],
    [10, 70, 10, 90, 20],
  );
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  // Airy swell
  scheduleNoise(ctx, now, {
    filter: 'bandpass',
    freqHz: 2500,
    freqEndHz: 7000,
    q: 2.5,
    volume: 0.06,
    attackSec: 0.15,
    durationSec: 0.45,
  });
  // Rising pentatonic sparkle with slight detune for shimmer
  const notes = [1046.5, 1318.51, 1567.98, 1760.0, 2093.0, 2637.02];
  notes.forEach((freq, idx) => {
    const t = now + idx * 0.042;
    const vol = 0.045 * (1 - idx * 0.08);
    scheduleTone(ctx, t, freq, 0.35, vol, 'sine', { attackSec: 0.006 });
    scheduleTone(ctx, t + 0.008, freq * 1.004, 0.3, vol * 0.5, 'sine', {
      attackSec: 0.006,
    });
  });
}

/** Very subtle UI tick for buttons. */
export function playUiTap(): void {
  if (isNativeHaptics()) {
    fireAndForget(() => Haptics.selectionChanged());
  } else {
    webVibrate(5);
  }
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  scheduleNoise(ctx, now, {
    filter: 'highpass',
    freqHz: 3000,
    q: 0.7,
    volume: 0.05,
    attackSec: 0.001,
    durationSec: 0.012,
  });
  scheduleTone(ctx, now, 1800, 0.03, 0.03, 'sine', { attackSec: 0.002 });
}

/** Gentle ship bell (it's your turn). */
export function playTurnStart(): void {
  hapticImpact(ImpactStyle.Medium, 20);
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  // Classic "ding-ding" with the second strike softer
  scheduleBell(ctx, now, 783.99, 0.09, 1.1); // G5
  scheduleBell(ctx, now + 0.26, 783.99, 0.06, 1.0);
}

/** Soft low "nope" (invalid action). */
export function playError(): void {
  hapticNotify(NotificationType.Error, [20, 50, 20]);
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  scheduleTone(ctx, now, 233.08, 0.11, 0.1, 'triangle', {
    attackSec: 0.008,
    lowpassHz: 900,
  });
  scheduleTone(ctx, now + 0.12, 196.0, 0.16, 0.1, 'triangle', {
    attackSec: 0.008,
    lowpassHz: 800,
    freqEndHz: 185,
  });
}

/** Maritime route placement: timber knock + soft wave crest. */
export function playBuildRoad(): void {
  playWoodPlace();
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  scheduleNoise(ctx, now + 0.05, {
    filter: 'lowpass',
    freqHz: 1200,
    freqEndHz: 500,
    q: 0.7,
    volume: 0.04,
    attackSec: 0.06,
    durationSec: 0.3,
  });
  scheduleTone(ctx, now + 0.04, 330, 0.16, 0.05, 'sine');
}

/** Port settlement construction: stone clack + harbor chime. */
export function playBuildPort(): void {
  hapticSequence(
    [
      [0, ImpactStyle.Medium],
      [80, ImpactStyle.Light],
    ],
    [24, 32, 26],
  );
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  scheduleStoneClack(ctx, now, 0.28);
  scheduleWoodTap(ctx, now + 0.08, 245, 0.16);
  scheduleBell(ctx, now + 0.12, 1046.5, 0.05, 0.5); // C6
  scheduleBell(ctx, now + 0.2, 1318.51, 0.045, 0.55); // E6
}

/** Citadel upgrade: deep stone thud + brass harmonic chord. */
export function playBuildCitadel(): void {
  hapticSequence(
    [
      [0, ImpactStyle.Heavy],
      [120, ImpactStyle.Medium],
    ],
    [32, 36, 44],
  );
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  scheduleStoneClack(ctx, now, 0.36);
  scheduleBrass(ctx, now + 0.08, 392.0, 0.45, 0.045); // G4
  scheduleBrass(ctx, now + 0.12, 493.88, 0.42, 0.04); // B4
  scheduleBrass(ctx, now + 0.16, 587.33, 0.42, 0.04); // D5
  scheduleBell(ctx, now + 0.22, 1567.98, 0.04, 0.6); // G6
}

/** Corsair activation: dramatic low naval horn + tense minor sting. */
export function playCorsairAlert(): void {
  hapticNotify(NotificationType.Warning, [30, 25, 45]);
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
  gain.gain.linearRampToValueAtTime(0.2, now + 0.05);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.44);

  osc.connect(filter);
  filter.connect(gain);
  gain.connect(out(ctx));
  releaseOnEnd(osc, filter, gain);

  osc.start(now);
  osc.stop(now + 0.46);

  scheduleTone(ctx, now + 0.08, 311.13, 0.28, 0.09, 'triangle'); // Eb4
}

/** Trade confirmation (bank, ports, or tide tokens): crisp coin chime. */
export function playTradeConfirm(): void {
  hapticNotify(NotificationType.Success, [16, 22, 18]);
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  scheduleTone(ctx, now, 659.25, 0.16, 0.11, 'sine');
  scheduleTone(ctx, now + 0.07, 880.0, 0.22, 0.11, 'sine');
  scheduleBell(ctx, now + 0.14, 1174.66, 0.06, 0.4);
}

/** Victory fanfare: brass call resolving into a sustained major chord. */
export function playVictoryFanfare(): void {
  hapticSequence(
    [
      [0, ImpactStyle.Medium],
      [130, ImpactStyle.Medium],
      [260, ImpactStyle.Medium],
      [400, ImpactStyle.Heavy],
    ],
    [40, 45, 40, 45, 90],
  );
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  scheduleBrass(ctx, now, 392.0, 0.12, 0.07); // G4
  scheduleBrass(ctx, now + 0.13, 523.25, 0.12, 0.07); // C5
  scheduleBrass(ctx, now + 0.26, 659.25, 0.12, 0.07); // E5
  // Held C major chord
  scheduleBrass(ctx, now + 0.4, 783.99, 0.9, 0.07); // G5
  scheduleBrass(ctx, now + 0.4, 659.25, 0.9, 0.045); // E5
  scheduleBrass(ctx, now + 0.4, 523.25, 0.9, 0.045); // C5
  scheduleBrass(ctx, now + 0.4, 261.63, 0.9, 0.04); // C4
  scheduleBell(ctx, now + 0.4, 2093.0, 0.035, 0.9); // C7 sparkle
}
