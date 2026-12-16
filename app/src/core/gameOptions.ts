import type { MapMode } from './types.ts';

/** Match settings chosen in the lobby, shared by the local client and the server. */
export const VICTORY_TARGETS = [8, 10, 12] as const;
export type VictoryTarget = (typeof VICTORY_TARGETS)[number];

export const MAP_MODES: readonly MapMode[] = ['balanced', 'random'];

export interface GameOptions {
  readonly victoryTarget: VictoryTarget;
  readonly mapMode: MapMode;
}

export const DEFAULT_GAME_OPTIONS: GameOptions = {
  victoryTarget: 10,
  mapMode: 'balanced',
};

/**
 * Validates options coming from an untrusted source (socket payloads, older clients).
 * Missing or unknown values fall back to `base`.
 */
export function normalizeGameOptions(
  raw: unknown,
  base: GameOptions = DEFAULT_GAME_OPTIONS,
): GameOptions {
  const candidate = (typeof raw === 'object' && raw !== null ? raw : {}) as {
    readonly victoryTarget?: unknown;
    readonly mapMode?: unknown;
  };
  return {
    victoryTarget:
      VICTORY_TARGETS.find((target) => target === candidate.victoryTarget) ??
      base.victoryTarget,
    mapMode: MAP_MODES.find((mode) => mode === candidate.mapMode) ?? base.mapMode,
  };
}
