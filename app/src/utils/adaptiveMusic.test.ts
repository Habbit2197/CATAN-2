import { describe, expect, it } from 'vitest';
import { createGameState, SEAT_PRESETS } from '../core/gameEngine.ts';
import { generateBoard } from '../core/hexMath.ts';
import { TIDE_TURNS } from '../core/obsidianRules.ts';
import type { GameState } from '../core/types.ts';
import { getMusicNotes, getMusicTension, STEP_SECONDS, STEPS_PER_BAR } from './adaptiveMusic.ts';
import type { MusicTension } from './adaptiveMusic.ts';

const TENSIONS: readonly MusicTension[] = ['exploration', 'expansion', 'climax'];

function match(points: readonly number[], target: number, patch: Partial<GameState> = {}): GameState {
  const state = createGameState(
    generateBoard(),
    SEAT_PRESETS.slice(0, points.length).map((p) => ({ ...p, isBot: true })),
    target,
    Math.random,
    'obsidian',
  );
  return {
    ...state,
    phase: 'MAIN_ACTION',
    players: state.players.map((p, i) => ({ ...p, victoryPoints: points[i] })),
    ...patch,
  };
}

describe('music tension', () => {
  it('rises when anyone reaches half the target, and again 2 points from winning', () => {
    expect(getMusicTension(match([0, 0, 0], 10))).toBe('exploration');
    expect(getMusicTension(match([2, 4, 3], 10))).toBe('exploration');
    expect(getMusicTension(match([2, 5, 3], 10))).toBe('expansion');
    expect(getMusicTension(match([2, 7, 3], 10))).toBe('expansion');
    expect(getMusicTension(match([2, 8, 3], 10))).toBe('climax');
  });

  it('keeps to the target of each match', () => {
    expect([3, 4, 5].map((points) => getMusicTension(match([points, 2], 7)))).toEqual(TENSIONS);
    expect([6, 7, 12].map((points) => getMusicTension(match([points, 2], 14)))).toEqual(TENSIONS);
  });

  it('reaches the climax with Fiebre Volcánica and settles when it passes', () => {
    const during = (turnSequence: number) => getMusicTension(match([2, 2, 2], 10, { turnSequence }));
    expect(during(2 * TIDE_TURNS)).toBe('exploration');
    expect(during(2 * TIDE_TURNS + 1)).toBe('climax');
    expect(during(3 * TIDE_TURNS + 1)).toBe('exploration');
  });

  it('adds up the points of a team', () => {
    const state = match([4, 1, 4, 1], 15);
    const teams = { ...state, players: state.players.map((p, i) => ({ ...p, teamId: i % 2 ? ('storm' as const) : ('dawn' as const) })) };
    expect(getMusicTension(state)).toBe('exploration');
    expect(getMusicTension(teams as unknown as GameState)).toBe('expansion');
  });

  it('does not give hidden points away, and stops with the match', () => {
    const state = match([4, 2, 2], 10);
    const card = { id: 'c', type: 'victory_point', boughtOnTurn: 1, played: false } as const;
    expect(
      getMusicTension({
        ...state,
        players: state.players.map((p) => ({ ...p, maneuverCards: [card, { ...card, id: 'd' }] })),
      }),
    ).toBe('exploration');
    expect(getMusicTension(match([10, 2, 2], 10, { phase: 'GAME_OVER' }))).toBeNull();
  });
});

describe('score', () => {
  const bars = (tension: MusicTension) =>
    Array.from({ length: 8 * STEPS_PER_BAR }, (_, step) => getMusicNotes(tension, step)).flat();
  const voices = (tension: MusicTension) => new Set(bars(tension).map((note) => note.voice));

  it('only gets a pulse from the expansion on, and gets faster and denser', () => {
    expect(voices('exploration')).toEqual(new Set(['pad', 'lead']));
    expect(voices('expansion')).toEqual(new Set(['pad', 'lead', 'bass', 'pulse', 'shaker']));
    expect(voices('climax')).toEqual(new Set(['pad', 'ostinato', 'brass', 'bass', 'pulse', 'shaker']));
    expect(bars('expansion').length).toBeGreaterThan(bars('exploration').length);
    expect(bars('climax').length).toBeGreaterThan(bars('expansion').length);
    expect(STEP_SECONDS.climax).toBeLessThan(STEP_SECONDS.expansion);
    expect(STEP_SECONDS.expansion).toBeLessThan(STEP_SECONDS.exploration);
  });

  it('stays in key and within an audible range', () => {
    const naturals = new Set([0, 2, 4, 5, 7, 9, 11]);
    for (const tension of TENSIONS) {
      for (const { voice, pitch, steps, accent } of bars(tension)) {
        expect(steps).toBeGreaterThan(0);
        expect(accent).toBeGreaterThan(0);
        expect(accent).toBeLessThanOrEqual(1);
        if (voice === 'pulse' || voice === 'shaker') continue;
        expect(pitch).toBeGreaterThanOrEqual(33);
        expect(pitch).toBeLessThanOrEqual(84);
        // The climax borrows B flat and C sharp
        if (tension !== 'climax') expect(naturals.has(pitch! % 12)).toBe(true);
      }
    }
  });
});
