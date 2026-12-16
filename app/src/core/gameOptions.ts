import type { BoardSize, MapMode, Ruleset } from './types.ts';

/** Match settings chosen in the lobby, shared by the local client and the server. */
export const VICTORY_TARGETS = [8, 10, 12] as const;
export type VictoryTarget = (typeof VICTORY_TARGETS)[number];

export const MAP_MODES: readonly MapMode[] = ['balanced', 'random', 'fog', 'obsidian_isle'];

/** Seconds per turn in online rooms; 0 means no limit. */
export const TURN_LIMITS = [0, 60, 90] as const;
export type TurnLimit = (typeof TURN_LIMITS)[number];

/** Crew sizes offered in the menus. */
export const SEAT_COUNTS = [3, 4, 5, 6] as const;
export type SeatCount = (typeof SEAT_COUNTS)[number];
export const MAX_PLAYERS = 6;

/** From this many players on, «Gran Flota» is compulsory and rivals build between turns. */
export const GRAND_FLEET_MIN_PLAYERS = 5;

/** Seconds that each person has in the special build of an online match. */
export const SPECIAL_BUILD_SECONDS = 20;

export const RULESETS: readonly Ruleset[] = ['obsidian', 'classic'];

export interface GameOptions {
  readonly victoryTarget: VictoryTarget;
  readonly mapMode: MapMode;
  /** Online only, enforced by the server. Absent means no limit. */
  readonly turnLimitSeconds?: TurnLimit;
  /** «Gran Flota»: the 30-tile map, also with fewer than 5 players. Absent means no. */
  readonly grandFleet?: boolean;
  /** «Rutas y Corsarios»: islands, ships and the Buque Corsario. Absent means no. */
  readonly corsairRoutes?: boolean;
  /**
   * «Alianzas»: two teams, in crews of 4 or 6. The number of players sets the victory
   * target, so `victoryTarget` is ignored. Absent means no.
   */
  readonly alliances?: boolean;
  /** Absent means 'classic': clients from before the enclaves cannot choose one. */
  readonly ruleset?: Ruleset;
}

/** What missing values stand for. */
export const DEFAULT_GAME_OPTIONS: GameOptions = {
  victoryTarget: 10,
  mapMode: 'balanced',
};

/** What the menus propose for a new match. */
export const NEW_MATCH_OPTIONS: GameOptions = { ...DEFAULT_GAME_OPTIONS, ruleset: 'obsidian' };

/** «Rutas y Corsarios» brings its own map, which only leaves open how the numbers fall. */
export function isMapModeAvailable(mapMode: MapMode, corsairRoutes: boolean = false): boolean {
  return !corsairRoutes || mapMode === 'balanced' || mapMode === 'random';
}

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
    readonly grandFleet?: unknown;
    readonly corsairRoutes?: unknown;
    readonly alliances?: unknown;
    readonly ruleset?: unknown;
  };
  const grandFleet =
    typeof candidate.grandFleet === 'boolean' ? candidate.grandFleet : base.grandFleet;
  const corsairRoutes =
    typeof candidate.corsairRoutes === 'boolean' ? candidate.corsairRoutes : base.corsairRoutes;
  const alliances =
    typeof candidate.alliances === 'boolean' ? candidate.alliances : base.alliances;
  const ruleset = RULESETS.find((id) => id === candidate.ruleset) ?? base.ruleset;
  const mapMode = MAP_MODES.find((mode) => mode === candidate.mapMode) ?? base.mapMode;
  const turnLimitSeconds =
    TURN_LIMITS.find((limit) => limit === candidate.turnLimitSeconds) ??
    base.turnLimitSeconds;
  return {
    victoryTarget:
      VICTORY_TARGETS.find((target) => target === candidate.victoryTarget) ??
      base.victoryTarget,
    mapMode: isMapModeAvailable(mapMode, corsairRoutes) ? mapMode : 'balanced',
    ...(turnLimitSeconds ? { turnLimitSeconds } : {}),
    ...(grandFleet ? { grandFleet } : {}),
    ...(corsairRoutes ? { corsairRoutes } : {}),
    ...(alliances ? { alliances } : {}),
    ...(ruleset === 'obsidian' ? { ruleset } : {}),
  };
}

/** Validates the crew size of a room; anything unknown means the classic four. */
export function normalizeSeatCount(raw: unknown): SeatCount {
  return SEAT_COUNTS.find((count) => count === raw) ?? 4;
}

export function getBoardSize(
  playerCount: number,
  options: Pick<GameOptions, 'grandFleet'> = {},
): BoardSize {
  return options.grandFleet || playerCount >= GRAND_FLEET_MIN_PLAYERS ? 'large' : 'standard';
}
