import { CAMPAIGN_CHAPTERS, countCompletedChapters } from '../core/campaign.ts';
import type { CampaignProgress } from '../core/campaign.ts';
import { getEffectiveVictoryPoints, getShips, isMatchWinner } from '../core/gameEngine.ts';
import { getIslands } from '../core/hexMath.ts';
import type { EnclaveType, GameState } from '../core/types.ts';
import type { UnlockedAchievements } from './achievements.ts';
import type { PlayerRecord } from './playerStats.ts';

/**
 * Trophies of «La Vitrina del Navegante». Everything here is worked out from what the device
 * already keeps (record, medals and campaign), so nothing can fall out of step with it.
 */

/* ------------------------------ Feats of a match ----------------------------- */

/** Counted over a player's finished matches. */
export const FEAT_IDS = [
  'enclaves',
  'trio',
  'summit',
  'ships',
  'four_isles',
  'islets',
  'night',
  'alliance',
  'fleet',
] as const;

export type FeatId = (typeof FEAT_IDS)[number];
export type FeatCounts = Readonly<Record<FeatId, number>>;

export const NO_FEATS = Object.fromEntries(FEAT_IDS.map((id) => [id, 0])) as FeatCounts;

const ALL_ENCLAVES: readonly EnclaveType[] = ['market', 'fortress', 'shipyard'];
export const SUMMIT_POINTS = 14;
const FULL_CREW = 6;
const ISLES = 4;

/** Whether a single network of routes and ships touches the four isles of «Rutas y Corsarios». */
export function connectsFourIsles(state: GameState, playerId: string): boolean {
  const { board, roads } = state;
  if (!board.isArchipelago) return false;
  const ships = getShips(state);
  const isleOfHex = new Map(
    getIslands(board).flatMap((hexIds, isle) => hexIds.map((id) => [id, isle] as const)),
  );
  const isOwn = (edgeId: string) => roads[edgeId] === playerId || ships[edgeId] === playerId;
  const seen = new Set<string>();

  for (const start of board.vertices) {
    if (seen.has(start.id) || !start.adjacentEdgeIds.some(isOwn)) continue;
    seen.add(start.id);
    const isles = new Set<number>();
    // Grows while it is being walked
    const network = [start.id];
    for (const vertexId of network) {
      const vertex = board.verticesById[vertexId];
      for (const hexId of vertex.adjacentHexIds) {
        const isle = isleOfHex.get(hexId);
        if (isle !== undefined) isles.add(isle);
      }
      for (const edgeId of vertex.adjacentEdgeIds) {
        if (!isOwn(edgeId)) continue;
        for (const next of board.edgesById[edgeId].vertexIds) {
          if (seen.has(next)) continue;
          seen.add(next);
          network.push(next);
        }
      }
    }
    if (isles.size >= ISLES) return true;
  }
  return false;
}

/** What `playerId` adds to their feats with a finished match, won or lost. */
export function getMatchFeats(
  state: GameState,
  playerId: string,
  { isNight }: { readonly isNight: boolean },
): FeatCounts {
  const me = state.players.find((p) => p.id === playerId);
  if (!me || state.phase !== 'GAME_OVER') return NO_FEATS;
  const enclaves = Object.values(state.buildings).flatMap((building) =>
    building.ownerId === playerId && building.enclave ? [building.enclave] : [],
  );
  const hasWon = isMatchWinner(state, playerId);
  const isFullCrew = state.players.length === FULL_CREW;
  const isAlliance = me.teamId !== undefined;
  return {
    enclaves: enclaves.length,
    trio: Number(ALL_ENCLAVES.every((id) => enclaves.includes(id))),
    summit: Number(hasWon && getEffectiveVictoryPoints(me) >= SUMMIT_POINTS),
    ships: me.stats.shipsBuilt ?? 0,
    four_isles: Number(connectsFourIsles(state, playerId)),
    islets: me.stats.isletGoods ?? 0,
    night: Number(hasWon && isNight),
    alliance: Number(hasWon && isFullCrew && isAlliance),
    fleet: Number(hasWon && isFullCrew && !isAlliance),
  };
}

/* ---------------------------------- Trophies --------------------------------- */

export const TIERS = ['bronze', 'silver', 'gold', 'obsidian'] as const;
export type TrophyTier = (typeof TIERS)[number];

export const TIER_LABELS: Readonly<Record<TrophyTier, string>> = {
  bronze: 'Bronce',
  silver: 'Plata',
  gold: 'Oro',
  obsidian: 'Obsidiana',
};

/** Reaching this tier of a trophy opens its title. */
export const TITLE_TIER: TrophyTier = 'silver';

export type TrophyId = FeatId | 'campaign';
export type TrophyGroup = 'conquest' | 'sea' | 'mastery';

export const TROPHY_GROUPS: readonly { readonly id: TrophyGroup; readonly name: string }[] = [
  { id: 'conquest', name: 'Conquista' },
  { id: 'sea', name: 'Dominio marítimo' },
  { id: 'mastery', name: 'Maestría' },
];

export interface TrophyDef {
  readonly id: TrophyId;
  readonly group: TrophyGroup;
  readonly name: string;
  /** Worn under the player's name. */
  readonly title: string;
  /** What each tier asks for, from Bronce to Obsidiana. */
  readonly goals: readonly [number, number, number, number];
  readonly describe: (goal: number) => string;
}

const times = (n: number, text: string) => (n === 1 ? `${text}.` : `${text} en ${n} partidas.`);
const wins = (n: number, how: string) => `Gana ${n === 1 ? 'una partida' : `${n} partidas`} ${how}.`;

export const TROPHIES: readonly TrophyDef[] = [
  {
    id: 'enclaves',
    group: 'conquest',
    name: 'Señorío de piedra',
    title: 'Señor de los Enclaves',
    goals: [3, 10, 25, 60],
    describe: (n) => `Construye ${n} enclaves entre todas tus partidas.`,
  },
  {
    id: 'trio',
    group: 'conquest',
    name: 'Las tres enseñas',
    title: 'Gobernador de las Islas',
    goals: [1, 3, 8, 20],
    describe: (n) =>
      n === 1
        ? 'Levanta Lonja, Fortaleza y Astillero en una misma partida.'
        : `Levanta Lonja, Fortaleza y Astillero en cada una de ${n} partidas.`,
  },
  {
    id: 'summit',
    group: 'conquest',
    name: 'Cima del archipiélago',
    title: 'Conquistador',
    goals: [1, 3, 6, 12],
    describe: (n) => wins(n, `con ${SUMMIT_POINTS} o más puntos de victoria`),
  },
  {
    id: 'ships',
    group: 'sea',
    name: 'Gran astillero',
    title: 'Armador Mayor',
    goals: [10, 40, 100, 250],
    describe: (n) => `Bota ${n} navíos entre todas tus partidas.`,
  },
  {
    id: 'four_isles',
    group: 'sea',
    name: 'Cuatro orillas',
    title: 'Señor de los Estrechos',
    goals: [1, 3, 7, 15],
    describe: (n) => times(n, 'Une las 4 islas de «Rutas y Corsarios» con una sola red'),
  },
  {
    id: 'islets',
    group: 'sea',
    name: 'Mercader de islotes',
    title: 'Tratante de Obsidiana',
    goals: [5, 25, 75, 200],
    describe: (n) => `Elige ${n} mercancías en los Islotes de Obsidiana.`,
  },
  {
    id: 'campaign',
    group: 'mastery',
    name: 'La gran travesía',
    title: 'Viajero de Kharos',
    goals: [1, 3, 5, 6],
    describe: (n) =>
      n === CAMPAIGN_CHAPTERS.length
        ? `Completa los ${n} capítulos de la Campaña.`
        : `Completa ${n === 1 ? 'un capítulo' : `${n} capítulos`} de la Campaña.`,
  },
  {
    id: 'night',
    group: 'mastery',
    name: 'Bajo las antorchas',
    title: 'Navegante Nocturno',
    goals: [1, 5, 15, 30],
    describe: (n) => wins(n, 'con el ambiente «Noche de Obsidiana»'),
  },
  {
    id: 'alliance',
    group: 'mastery',
    name: 'Pacto de tres',
    title: 'Voz de la Alianza',
    goals: [1, 3, 8, 20],
    describe: (n) => wins(n, 'de «Alianzas» 3 contra 3'),
  },
  {
    id: 'fleet',
    group: 'mastery',
    name: 'Seis velas',
    title: 'Azote de la Gran Flota',
    goals: [1, 3, 8, 20],
    describe: (n) => wins(n, 'de «Gran Flota» con 6 navegantes, sin equipos'),
  },
];

export function getTrophy(id: TrophyId): TrophyDef {
  return TROPHIES.find((trophy) => trophy.id === id)!;
}

/** How many tiers a value has reached: 0 for none, 4 for Obsidiana. */
export function getTierCount(trophy: TrophyDef, value: number): number {
  return trophy.goals.filter((goal) => value >= goal).length;
}

export interface TrophyStanding {
  readonly trophy: TrophyDef;
  readonly value: number;
  /** null before Bronce. */
  readonly tier: TrophyTier | null;
  readonly tierCount: number;
  /** null once Obsidiana is reached. */
  readonly next: { readonly tier: TrophyTier; readonly goal: number } | null;
  readonly hasTitle: boolean;
}

/* -------------------------------- XP and ranks ------------------------------- */

const XP_PER_MATCH = 20;
const XP_PER_WIN = 40;
const XP_PER_MEDAL = 60;
export const TIER_XP: Readonly<Record<TrophyTier, number>> = {
  bronze: 50,
  silver: 120,
  gold: 250,
  obsidian: 500,
};

export interface Rank {
  readonly name: string;
  readonly minXp: number;
}

export const RANKS: readonly Rank[] = [
  { name: 'Grumete', minXp: 0 },
  { name: 'Marinero', minXp: 150 },
  { name: 'Timonel', minXp: 400 },
  { name: 'Contramaestre', minXp: 900 },
  { name: 'Piloto', minXp: 1700 },
  { name: 'Capitán', minXp: 3000 },
  { name: 'Comodoro', minXp: 5000 },
  { name: 'Almirante', minXp: 8000 },
  { name: 'Leyenda de Kharos', minXp: 11000 },
];

export interface NavigatorSummary {
  readonly xp: number;
  readonly rank: Rank;
  readonly nextRank: Rank | null;
  readonly trophies: readonly TrophyStanding[];
  /** Tiers reached over all the trophies, of TIERS.length each. */
  readonly tierTotal: number;
}

export interface NavigatorData {
  readonly record: PlayerRecord;
  readonly medals: UnlockedAchievements;
  readonly campaign: CampaignProgress;
}

export function summarizeNavigator({ record, medals, campaign }: NavigatorData): NavigatorSummary {
  const trophies = TROPHIES.map((trophy): TrophyStanding => {
    const value = trophy.id === 'campaign' ? countCompletedChapters(campaign) : record.feats[trophy.id];
    const tierCount = getTierCount(trophy, value);
    return {
      trophy,
      value,
      tierCount,
      tier: TIERS[tierCount - 1] ?? null,
      next: tierCount < TIERS.length ? { tier: TIERS[tierCount], goal: trophy.goals[tierCount] } : null,
      hasTitle: tierCount > TIERS.indexOf(TITLE_TIER),
    };
  });
  const xp =
    record.played * XP_PER_MATCH +
    record.wins * XP_PER_WIN +
    Object.keys(medals).length * XP_PER_MEDAL +
    trophies.reduce(
      (sum, { tierCount }) => sum + TIERS.slice(0, tierCount).reduce((all, tier) => all + TIER_XP[tier], 0),
      0,
    );
  const rankIndex = RANKS.findLastIndex(({ minXp }) => xp >= minXp);
  return {
    xp,
    rank: RANKS[rankIndex],
    nextRank: RANKS[rankIndex + 1] ?? null,
    trophies,
    tierTotal: trophies.reduce((sum, { tierCount }) => sum + tierCount, 0),
  };
}

/** Trophies that have climbed at least one tier between two summaries. */
export function getNewTiers(before: NavigatorSummary, after: NavigatorSummary): readonly TrophyStanding[] {
  return after.trophies.filter((standing, i) => standing.tierCount > before.trophies[i].tierCount);
}
