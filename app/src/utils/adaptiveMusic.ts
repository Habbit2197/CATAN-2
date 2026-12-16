import { getPublicSidePoints } from '../core/gameEngine.ts';
import { isTide } from '../core/obsidianRules.ts';
import type { GameState } from '../core/types.ts';

/**
 * What the ambient music plays and when it changes. Only data and pure functions:
 * soundEffects.ts turns the notes into sound.
 */

export type MusicTension = 'exploration' | 'expansion' | 'climax';

/** Points short of the target from which the end is near. */
const CLIMAX_MARGIN = 2;

/**
 * How tense a match is, or null once it is over. It only looks at public points: music that
 * reacted to hidden cards would give them away.
 */
export function getMusicTension(state: GameState): MusicTension | null {
  if (state.phase === 'GAME_OVER') return null;
  const best = Math.max(...state.players.map((player) => getPublicSidePoints(state, player)));
  if (best >= state.victoryTarget - CLIMAX_MARGIN || isTide(state, 'volcanic_fever')) return 'climax';
  return best >= state.victoryTarget / 2 ? 'expansion' : 'exploration';
}

export type MusicVoice = 'pad' | 'lead' | 'bass' | 'ostinato' | 'brass' | 'pulse' | 'shaker';

export interface MusicNote {
  readonly voice: MusicVoice;
  /** MIDI number; percussion has none. */
  readonly pitch?: number;
  /** Length in steps. */
  readonly steps: number;
  /** 0–1 within its voice. */
  readonly accent: number;
}

/** Quavers in a bar. The tension only changes on the first one. */
export const STEPS_PER_BAR = 8;

/** Length of a quaver: about 70, 88 and 112 beats per minute. */
export const STEP_SECONDS: Readonly<Record<MusicTension, number>> = {
  exploration: 0.43,
  expansion: 0.34,
  climax: 0.268,
};

/** One chord a bar, root first. Dorian and open until the climax, which turns to A major. */
const CALM_CHORDS: readonly (readonly number[])[] = [
  [50, 57, 62, 65],
  [48, 55, 60, 64],
  [55, 59, 62, 67],
  [57, 60, 64, 69],
];
const TENSE_CHORDS: readonly (readonly number[])[] = [
  [50, 57, 62, 65],
  [46, 58, 62, 65],
  [55, 58, 62, 67],
  [57, 61, 64, 67],
];

/** Melody by step over eight bars: [step, pitch, length]. */
const MELODY: readonly (readonly [step: number, pitch: number, steps: number])[] = [
  [0, 69, 3], [3, 72, 1], [4, 74, 4],
  [8, 72, 4], [12, 67, 4],
  [16, 71, 3], [19, 74, 1], [20, 71, 4],
  [24, 69, 7],
  [32, 74, 4], [36, 77, 2], [38, 76, 2],
  [40, 79, 4], [44, 76, 4],
  [48, 74, 2], [50, 71, 2], [52, 67, 4],
  [56, 69, 8],
];
const MELODY_STEPS = 64;

/** Broken chord of the climax, as positions in the chord. */
const OSTINATO = [0, 2, 1, 2, 3, 2, 1, 2] as const;

/** Everything that starts on a step, counted from the beginning of the music. */
export function getMusicNotes(tension: MusicTension, step: number): MusicNote[] {
  const beat = step % STEPS_PER_BAR;
  const chords = tension === 'climax' ? TENSE_CHORDS : CALM_CHORDS;
  const chord = chords[Math.floor(step / STEPS_PER_BAR) % chords.length];
  const notes: MusicNote[] = [];

  if (beat === 0) {
    for (const pitch of chord.slice(1)) {
      notes.push({ voice: 'pad', pitch, steps: STEPS_PER_BAR, accent: 1 });
    }
  }
  if (tension !== 'climax') {
    const note = MELODY.find(([at]) => at === step % MELODY_STEPS);
    if (note) notes.push({ voice: 'lead', pitch: note[1], steps: note[2], accent: beat === 0 ? 1 : 0.8 });
  }
  if (tension === 'expansion') {
    if (beat % 4 === 0) {
      notes.push({ voice: 'pulse', steps: 1, accent: beat === 0 ? 0.7 : 0.45 });
      notes.push({ voice: 'bass', pitch: chord[0] - 12, steps: 3, accent: 0.7 });
    }
    if (beat % 4 === 2) notes.push({ voice: 'shaker', steps: 1, accent: 0.6 });
  }
  if (tension === 'climax') {
    notes.push({ voice: 'ostinato', pitch: chord[OSTINATO[beat]] + 12, steps: 1, accent: beat % 4 === 0 ? 1 : 0.7 });
    if (beat === 0) notes.push({ voice: 'brass', pitch: chord[0], steps: 6, accent: 1 });
    if (beat % 2 === 0) {
      notes.push({ voice: 'pulse', steps: 1, accent: beat === 0 ? 1 : 0.65 });
      notes.push({ voice: 'bass', pitch: chord[0] - 12, steps: 2, accent: 1 });
    } else {
      notes.push({ voice: 'shaker', steps: 1, accent: 1 });
    }
    // Pick-up into the next bar
    if (beat === 7) notes.push({ voice: 'pulse', steps: 1, accent: 0.5 });
  }
  return notes;
}
