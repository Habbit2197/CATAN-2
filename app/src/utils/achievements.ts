import { CAPTAIN_ORDER, CAPTAINS } from '../core/captains.ts';
import type { CaptainId } from '../core/captains.ts';
import type { GameState } from '../core/types.ts';

/** Nautical medals: decided from the match state and kept on this device. */
export const SWIFT_WIN_TURNS = 45;

export type AchievementId = `win_${CaptainId}` | 'dominion' | 'swift' | 'no_ports' | 'beat_strategist';

export interface AchievementDef {
  readonly id: AchievementId;
  readonly name: string;
  readonly description: string;
  /** Engraved with the captain's emblem instead of an icon. */
  readonly captainId?: CaptainId;
}

const CAPTAIN_MEDAL_NAMES: Readonly<Record<CaptainId, string>> = {
  cartographer: 'Carta completa',
  merchant: 'Balanza de oro',
  forger: 'Yunque de obsidiana',
  lookout: 'Ojo del Corsario',
};

export const ACHIEVEMENTS: readonly AchievementDef[] = [
  ...CAPTAIN_ORDER.map((captainId): AchievementDef => ({
    id: `win_${captainId}`,
    name: CAPTAIN_MEDAL_NAMES[captainId],
    description: `Gana una partida con ${CAPTAINS[captainId].name}.`,
    captainId,
  })),
  {
    id: 'dominion',
    name: 'Dominio del archipiélago',
    description: 'Controla a la vez la Gran Ruta Comercial y el Mayor Ejército.',
  },
  {
    id: 'swift',
    name: 'Viento en popa',
    description: `Gana antes de que la mesa juegue ${SWIFT_WIN_TURNS} turnos.`,
  },
  {
    id: 'no_ports',
    name: 'Sin amarres',
    description: 'Gana sin cambiar recursos con la ventaja de un muelle 3:1 o 2:1.',
  },
  {
    id: 'beat_strategist',
    name: 'Jaque al Estratega',
    description: 'Gana una partida en la que navegue un Gran Estratega.',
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
  if (state.phase !== 'GAME_OVER' || state.winnerId !== playerId) return earned;

  earned.push(`win_${me.captainId}`);
  if (state.turnSequence < SWIFT_WIN_TURNS) earned.push('swift');
  // Absent on servers that do not count it yet: unknown is not zero
  if (me.stats.portTradesMade === 0) earned.push('no_ports');
  if (state.players.some((p) => p.isBot && p.botLevel === 'strategist')) {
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

/** Stores the medals not won before and returns only those. */
export function unlockAchievements(ids: readonly AchievementId[]): readonly AchievementDef[] {
  const unlocked = readUnlockedAchievements();
  const fresh = ACHIEVEMENTS.filter(({ id }) => ids.includes(id) && unlocked[id] === undefined);
  if (fresh.length === 0) return fresh;
  const now = Date.now();
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ ...unlocked, ...Object.fromEntries(fresh.map(({ id }) => [id, now])) }),
    );
  } catch {
    // Ignore storage restriction
  }
  return fresh;
}
