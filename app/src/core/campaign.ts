import { CAPTAIN_ORDER } from './captains.ts';
import type { CaptainId } from './captains.ts';
import {
  checkDistanceRule,
  createGameState,
  endMatch,
  getEffectiveVictoryPoints,
  getPlayerPieceCounts,
  getShips,
  SEAT_PRESETS,
} from './gameEngine.ts';
import { getBoardSize } from './gameOptions.ts';
import { generateBoard } from './hexMath.ts';
import type { BotLevel, GameState, MapMode, PlayerState } from './types.ts';

/** «La Travesía de Obsidiana»: six solo matches, each opened by winning the one before. */

export type CampaignChapterId = 'landing' | 'tides' | 'strait' | 'mist' | 'volcano' | 'throne';

export interface CampaignChapter {
  readonly id: CampaignChapterId;
  readonly title: string;
  readonly victoryTarget: number;
  /** One rival of the AI for each level. */
  readonly rivals: readonly BotLevel[];
  readonly mapMode: MapMode;
  /** The 30-tile map, also with a short crew. Absent means no. */
  readonly grandFleet?: boolean;
  readonly corsairRoutes?: boolean;
  /** See GameState. */
  readonly tideTurns?: number;
}

export const CAMPAIGN_CHAPTERS: readonly CampaignChapter[] = [
  {
    id: 'landing',
    title: 'El Desembarco',
    victoryTarget: 7,
    rivals: ['apprentice'],
    mapMode: 'balanced',
    tideTurns: 0,
  },
  {
    id: 'tides',
    title: 'Mareas Vivas',
    victoryTarget: 8,
    rivals: ['navigator', 'apprentice'],
    mapMode: 'balanced',
    tideTurns: 3,
  },
  {
    id: 'strait',
    title: 'Estrecho de los Corsarios',
    victoryTarget: 10,
    rivals: ['navigator', 'navigator'],
    mapMode: 'balanced',
    corsairRoutes: true,
  },
  {
    id: 'mist',
    title: 'Niebla del Norte',
    victoryTarget: 10,
    rivals: ['navigator', 'navigator', 'navigator'],
    mapMode: 'fog',
  },
  {
    id: 'volcano',
    title: 'La Boca del Volcán',
    victoryTarget: 12,
    rivals: ['strategist', 'navigator', 'navigator'],
    // Only the large isle has two volcanoes in its crater
    mapMode: 'obsidian_isle',
    grandFleet: true,
  },
  {
    id: 'throne',
    title: 'El Trono de Obsidiana',
    victoryTarget: 14,
    rivals: ['strategist', 'navigator', 'strategist', 'navigator', 'navigator'],
    mapMode: 'balanced',
  },
];

export function getCampaignChapter(id: CampaignChapterId): CampaignChapter {
  return CAMPAIGN_CHAPTERS.find((chapter) => chapter.id === id)!;
}

/** From 1 to 6. */
export function getChapterNumber(id: CampaignChapterId): number {
  return CAMPAIGN_CHAPTERS.findIndex((chapter) => chapter.id === id) + 1;
}

/** null after the last one. */
export function getNextChapter(id: CampaignChapterId): CampaignChapter | null {
  return CAMPAIGN_CHAPTERS[getChapterNumber(id)] ?? null;
}

/** When each chapter was first won, in milliseconds. */
export type CampaignProgress = Readonly<Partial<Record<CampaignChapterId, number>>>;

/** Keeps what can be trusted of a stored progress, whatever its shape. */
export function parseCampaignProgress(raw: unknown): CampaignProgress {
  if (typeof raw !== 'object' || raw === null) return {};
  const data = raw as Record<string, unknown>;
  return Object.fromEntries(
    CAMPAIGN_CHAPTERS.flatMap(({ id }) => {
      const at = data[id];
      return typeof at === 'number' && Number.isFinite(at) ? [[id, at]] : [];
    }),
  );
}

/** A chapter already won stays open to be sailed again. */
export function isChapterOpen(progress: CampaignProgress, id: CampaignChapterId): boolean {
  const previous = CAMPAIGN_CHAPTERS[getChapterNumber(id) - 2];
  return !previous || progress[id] !== undefined || progress[previous.id] !== undefined;
}

export function countCompletedChapters(progress: CampaignProgress): number {
  return CAMPAIGN_CHAPTERS.filter(({ id }) => progress[id] !== undefined).length;
}

export function isCampaignComplete(progress: CampaignProgress): boolean {
  return countCompletedChapters(progress) === CAMPAIGN_CHAPTERS.length;
}

/** The first chapter still to be won, or the last one once they all are. */
export function getCurrentChapter(progress: CampaignProgress): CampaignChapter {
  return CAMPAIGN_CHAPTERS.find(({ id }) => progress[id] === undefined) ?? CAMPAIGN_CHAPTERS.at(-1)!;
}

/** Winning again keeps the first date, and returns the same object. */
export function completeChapter(
  progress: CampaignProgress,
  id: CampaignChapterId,
  now: number,
): CampaignProgress {
  return progress[id] !== undefined || !isChapterOpen(progress, id) ? progress : { ...progress, [id]: now };
}

/** A new match of a chapter. The first seat is the player's; no rival repeats their captain. */
export function createCampaignGame(
  id: CampaignChapterId,
  captainId: CaptainId,
  rng: () => number = Math.random,
): GameState {
  const chapter = getCampaignChapter(id);
  const crewSize = 1 + chapter.rivals.length;
  const rivalCaptains = CAPTAIN_ORDER.filter((other) => other !== captainId);
  return createGameState(
    generateBoard(rng, chapter.mapMode, getBoardSize(crewSize, chapter), chapter.corsairRoutes),
    SEAT_PRESETS.slice(0, crewSize).map((preset, seat) =>
      seat === 0
        ? { ...preset, captainId }
        : {
            ...preset,
            name: `${preset.name} (IA)`,
            captainId: rivalCaptains[seat - 1],
            isBot: true,
            botLevel: chapter.rivals[seat - 1],
          },
    ),
    chapter.victoryTarget,
    rng,
    'obsidian',
    chapter.tideTurns,
  );
}

/** Whether a player could still found a port, with as many routes as they have left. */
function canReachFreeSpot(state: GameState, playerId: string): boolean {
  const { board, buildings, roads } = state;
  const ships = getShips(state);
  const pieces = getPlayerPieceCounts(state, playerId);
  if (pieces.settlementsLeft === 0) return false;
  const isOwnRoute = (edgeId: string) => roads[edgeId] === playerId || ships[edgeId] === playerId;
  let frontier = board.vertices.filter((v) => v.adjacentEdgeIds.some(isOwnRoute)).map((v) => v.id);
  const seen = new Set(frontier);
  const supply = pieces.roadsLeft + (board.isArchipelago ? pieces.shipsLeft : 0);
  for (let routesLeft = supply; frontier.length > 0; routesLeft--) {
    if (frontier.some((id) => checkDistanceRule(board, buildings, id))) return true;
    if (routesLeft === 0) return false;
    const next: string[] = [];
    for (const id of frontier) {
      // A rival's building closes the way
      if (buildings[id] && buildings[id].ownerId !== playerId) continue;
      for (const edgeId of board.verticesById[id].adjacentEdgeIds) {
        if (roads[edgeId] || ships[edgeId]) continue;
        for (const other of board.edgesById[edgeId].vertexIds) {
          if (seen.has(other)) continue;
          seen.add(other);
          next.push(other);
        }
      }
    }
    frontier = next;
  }
  return false;
}

/** Whether a player has a point left to earn; spare cards and routes alone give none. */
function canStillGrow(state: GameState, player: PlayerState): boolean {
  const { settlements, citiesLeft } = getPlayerPieceCounts(state, player.id);
  const knights = player.maneuverCards.filter((card) => card.type === 'knight' && !card.played).length;
  return (
    (settlements > 0 && citiesLeft > 0) ||
    // The AI may hoard its knights for ever, so they only hold the match open for the player
    (!player.isBot &&
      state.largestArmyOwnerId !== player.id &&
      knights > 0 &&
      player.knightsPlayed + knights > state.largestArmySize) ||
    canReachFreeSpot(state, player.id)
  );
}

/**
 * With a full crew and a high target the isle can run out of room before anyone gets there.
 * Once the manoeuvres are gone and nobody can found or upgrade, the match goes to whoever has
 * most points, and to the player in a tie. Returns the same state while there is play left.
 */
export function settleStalledChapter(state: GameState): GameState {
  if (state.phase !== 'ROLL_DICE' || state.maneuverDeck.length > 0) return state;
  if (state.players.some((player) => canStillGrow(state, player))) return state;

  // The player sits first, so a tie falls on their side
  const winner = state.players.reduce((best, player) =>
    getEffectiveVictoryPoints(player) > getEffectiveVictoryPoints(best) ? player : best,
  );
  return endMatch(
    state,
    winner.id,
    `No queda sitio en la isla: ${winner.name} gana la partida con ${getEffectiveVictoryPoints(winner)} PV.`,
  );
}
