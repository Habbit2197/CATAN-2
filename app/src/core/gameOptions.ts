import type { MapMode } from './types.ts';

/** Match settings chosen in the lobby, shared by the local client and the server. */
export const VICTORY_TARGETS = [8, 10, 12] as const;
export type VictoryTarget = (typeof VICTORY_TARGETS)[number];

export const MAP_MODES: readonly MapMode[] = ['balanced', 'random', 'fog', 'obsidian_isle'];

/** Seconds per turn in online rooms; 0 means no limit. */
export const TURN_LIMITS = [0, 60, 90] as const;
export type TurnLimit = (typeof TURN_LIMITS)[number];

export interface GameOptions {
  readonly victoryTarget: VictoryTarget;
  readonly mapMode: MapMode;
  /** Online only, enforced by the server. Absent means no limit. */
  readonly turnLimitSeconds?: TurnLimit;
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
    readonly turnLimitSeconds?: unknown;
  };
  const turnLimitSeconds =
    TURN_LIMITS.find((limit) => limit === candidate.turnLimitSeconds) ??
    base.turnLimitSeconds;
  return {
    victoryTarget:
      VICTORY_TARGETS.find((target) => target === candidate.victoryTarget) ??
      base.victoryTarget,
    mapMode: MAP_MODES.find((mode) => mode === candidate.mapMode) ?? base.mapMode,
    ...(turnLimitSeconds ? { turnLimitSeconds } : {}),
  };
}
