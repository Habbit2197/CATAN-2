import { STARTER_CAPTAINS } from '../core/captains.ts';
import type { CaptainId } from '../core/captains.ts';
import { isMatchWinner } from '../core/gameEngine.ts';
import { areAllies } from '../core/teams.ts';
import type { GameState } from '../core/types.ts';
import { CAPTAINS } from '../i18n/game.ts';
import { getT } from '../i18n/index.ts';

/** Nautical medals: decided from the match state and kept on this device. */
export const SWIFT_WIN_TURNS = 45;

type StarterCaptainId = (typeof STARTER_CAPTAINS)[number];

export type AchievementId = `win_${StarterCaptainId}` | 'dominion' | 'swift' | 'no_ports' | 'beat_strategist';

export interface AchievementDef {
  readonly id: AchievementId;
  readonly name: string;
  readonly description: string;
  /** Engraved with the captain's emblem instead of an icon. */
  readonly captainId?: CaptainId;
}

const CAPTAIN_MEDAL_NAMES: Readonly<Record<StarterCaptainId, string>> = {
  get cartographer() { return getT().medals.winCartographer; },
  get merchant() { return getT().medals.winMerchant; },
  get forger() { return getT().medals.winForger; },
  get lookout() { return getT().medals.winLookout; },
};

export const ACHIEVEMENTS: readonly AchievementDef[] = [
  ...STARTER_CAPTAINS.map((captainId): AchievementDef => ({
    id: `win_${captainId}`,
    get name() { return CAPTAIN_MEDAL_NAMES[captainId]; },
    get description() { return getT().medals.captainGoal(CAPTAINS[captainId].name); },
    captainId,
  })),
  {
    id: 'dominion',
    get name() { return getT().medals.dominion; },
    get description() { return getT().medals.dominionGoal; },
  },
  {
    id: 'swift',
    get name() { return getT().medals.swift; },
    get description() { return getT().medals.swiftGoal(SWIFT_WIN_TURNS); },
  },
  {
    id: 'no_ports',
    get name() { return getT().medals.noPorts; },
    get description() { return getT().medals.noPortsGoal; },
  },
  {
    id: 'beat_strategist',
    get name() { return getT().medals.strategist; },
    get description() { return getT().medals.strategistGoal; },
  },
];

/** Medals that `playerId` deserves in this state. Most of them need a win. */
export function evaluateAchievements(state: GameState, playerId: string): AchievementId[] {
  const me = state.players.find((p) => p.id === playerId);
  if (!me) return [];
  const earned: AchievementId[] = [];
  if (state.longestRoadOwnerId === playerId && state.largestArmyOwnerId === playerId) {
    earned.push('dominion');
  }
  if (state.phase !== 'GAME_OVER' || !isMatchWinner(state, playerId)) return earned;

  const captainMedal = ACHIEVEMENTS.find((medal) => medal.captainId === me.captainId);
  if (captainMedal) earned.push(captainMedal.id);
  if (state.turnSequence < SWIFT_WIN_TURNS) earned.push('swift');
  // Absent on servers that do not count it yet: unknown is not zero
  if (me.stats.portTradesMade === 0) earned.push('no_ports');
  if (
    state.players.some(
      (p) => p.isBot && p.botLevel === 'strategist' && !areAllies(state, playerId, p.id),
    )
  ) {
    earned.push('beat_strategist');
  }
  return earned;
}

const STORAGE_KEY = 'catan-achievements-v1';

/** Unlock time in milliseconds by medal. */
export type UnlockedAchievements = Readonly<Partial<Record<AchievementId, number>>>;

export function readUnlockedAchievements(): UnlockedAchievements {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (typeof parsed !== 'object' || parsed === null) return {};
    const data = parsed as Record<string, unknown>;
    return Object.fromEntries(
      ACHIEVEMENTS.flatMap(({ id }) => {
        const at = data[id];
        return typeof at === 'number' && Number.isFinite(at) ? [[id, at]] : [];
      }),
    );
  } catch {
    return {};
  }
}

/** Medal that opens each extra captain; the ones missing here are open from the start. */
const CAPTAIN_UNLOCKS: Readonly<Partial<Record<CaptainId, AchievementId>>> = {
  shipowner: 'win_merchant',
  astronomer: 'dominion',
};

/** The medal still needed to sail with a captain, or null once it can be chosen. */
export function getMissingMedal(
  captainId: CaptainId,
  unlocked: UnlockedAchievements,
): AchievementDef | null {
  const medalId = CAPTAIN_UNLOCKS[captainId];
  return medalId === undefined || unlocked[medalId] !== undefined
    ? null
    : (ACHIEVEMENTS.find(({ id }) => id === medalId) ?? null);
}

/** Captain opened by a medal, if any. */
export function getCaptainUnlockedBy(medalId: AchievementId): CaptainId | null {
  const ids = Object.keys(CAPTAIN_UNLOCKS) as CaptainId[];
  return ids.find((id) => CAPTAIN_UNLOCKS[id] === medalId) ?? null;
}

export function writeUnlockedAchievements(unlocked: UnlockedAchievements): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(unlocked));
  } catch {
    // Ignore storage restriction
  }
}

/** Stores the medals not won before and returns only those. */
export function unlockAchievements(ids: readonly AchievementId[]): readonly AchievementDef[] {
  const unlocked = readUnlockedAchievements();
  const fresh = ACHIEVEMENTS.filter(({ id }) => ids.includes(id) && unlocked[id] === undefined);
  if (fresh.length === 0) return fresh;
  const now = Date.now();
  writeUnlockedAchievements({ ...unlocked, ...Object.fromEntries(fresh.map(({ id }) => [id, now])) });
  return fresh;
}
