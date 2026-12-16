import {
  canAffordRoad,
  createGameState,
  getActivePlayer,
  getLegalRoadEdges,
  getLegalRobberHexIds,
  getLegalSetupRoadEdges,
  getLegalSetupSettlementVertices,
  hasPendingDiscards,
} from '../core/gameEngine.ts';
import { generateBoard, getVertexPips, getVisiblePips } from '../core/hexMath.ts';
import type { GameState } from '../core/types.ts';
import { getT } from '../i18n/index.ts';

/**
 * Guided practice match against two apprentices. It is a real game on a real board: only
 * the dice are scripted, and only until the player has moved the corsair.
 */
export const TUTORIAL_PLAYER_ID = 'p1';

export interface TutorialProgress {
  readonly hasMovedRobber: boolean;
  /** The player finished the lesson and went on with the match. */
  readonly isDismissed: boolean;
}

export const NEW_TUTORIAL: TutorialProgress = { hasMovedRobber: false, isDismissed: false };

export interface TutorialHint {
  /** 4 once the three milestones are done. */
  readonly milestone: 1 | 2 | 3 | 4;
  readonly title: string;
  readonly text: string;
  /** HUD control to highlight. */
  readonly focus?: 'roll' | 'road' | 'end-turn';
  /** Spot of the board to point at. */
  readonly target?: { readonly kind: 'vertex' | 'edge' | 'hex'; readonly id: string };
}

export function createTutorialGame(rng: () => number = Math.random): GameState {
  const t = getT();
  const state = createGameState(
    generateBoard(rng, 'balanced'),
    [
      { id: TUTORIAL_PLAYER_ID, name: t.tutorial.you, color: '#ef4444', captainId: 'merchant' },
      { id: 'p2', name: 'Mateo (IA)', color: '#3b82f6', captainId: 'cartographer', isBot: true, botLevel: 'apprentice' },
      { id: 'p3', name: 'Sofía (IA)', color: '#f59e0b', captainId: 'forger', isBot: true, botLevel: 'apprentice' },
    ],
    10,
    rng,
  );
  // Enough for one route, so that the second milestone never depends on luck
  return {
    ...state,
    players: state.players.map((p) =>
      p.id === TUTORIAL_PLAYER_ID ? { ...p, resources: { ...p.resources, wood: 1, brick: 1 } } : p,
    ),
  };
}

function best(ids: readonly string[], score: (id: string) => number): string | undefined {
  let winner: string | undefined;
  let top = -Infinity;
  for (const id of ids) {
    const value = score(id);
    if (value > top) {
      top = value;
      winner = id;
    }
  }
  return winner;
}

/** Best site that a route leads to: its free end or one step further. */
function scoreRoute(state: GameState, edgeId: string): number {
  const { verticesById, edgesById } = state.board;
  const isFree = (id: string) =>
    !state.buildings[id] && verticesById[id].adjacentVertexIds.every((adj) => !state.buildings[adj]);
  const reached = edgesById[edgeId].vertexIds.filter((id) => !state.buildings[id]);
  const sites = reached.flatMap((id) => [id, ...verticesById[id].adjacentVertexIds]).filter(isFree);
  return Math.max(0, ...sites.map((id) => getVertexPips(state.board, id).pips));
}

function scoreRobbery(state: GameState, hexId: string): number {
  const hex = state.board.hexesById[hexId];
  const owners = hex.vertexIds.flatMap((id) => state.buildings[id]?.ownerId ?? []);
  if (owners.includes(TUTORIAL_PLAYER_ID)) return -1;
  return owners.length * getVisiblePips(hex);
}

function hasBuilt(state: GameState): boolean {
  const { stats } = state.players.find((p) => p.id === TUTORIAL_PLAYER_ID)!;
  // Two ports and two routes come from the opening
  return stats.roadsBuilt > 2 || stats.settlementsBuilt > 2 || stats.citiesBuilt > 0;
}

export function getTutorialHint(
  state: GameState,
  progress: TutorialProgress,
  isRouteArmed: boolean,
): TutorialHint {
  const t = getT();
  const active = getActivePlayer(state);
  const isMine = active.id === TUTORIAL_PLAYER_ID;

  if (state.phase === 'SETUP_ROUND_1' || state.phase === 'SETUP_ROUND_2') {
    if (!isMine) {
      return { milestone: 1, title: t.tutorial.deployTitle, text: t.tutorial.deployText };
    }
    const isSecond = state.phase === 'SETUP_ROUND_2';
    if (state.setupStep === 'SETTLEMENT') {
      const id = best(getLegalSetupSettlementVertices(state), (v) => getVertexPips(state.board, v).pips);
      return {
        milestone: 1,
        title: isSecond ? t.tutorial.secondPort : t.tutorial.firstPort,
        text: isSecond
          ? t.tutorial.secondPortText
          : t.tutorial.firstPortText,
        ...(id ? { target: { kind: 'vertex', id } } : {}),
      };
    }
    const id = best(getLegalSetupRoadEdges(state), (e) => scoreRoute(state, e));
    return {
      milestone: 1,
      title: t.tutorial.pathTitle,
      text: t.tutorial.pathText,
      ...(id ? { target: { kind: 'edge', id } } : {}),
    };
  }

  if (state.phase === 'GAME_OVER' || (progress.hasMovedRobber && state.phase !== 'MOVE_ROBBER')) {
    return {
      milestone: 4,
      title: t.tutorial.doneTitle,
      text: t.tutorial.doneText,
    };
  }

  const built = hasBuilt(state);
  if (!isMine) {
    return {
      milestone: built ? 3 : 2,
      title: t.tutorial.turnOf(active.name.replace(' (IA)', '')),
      text: t.tutorial.turnOfText,
    };
  }

  if (state.phase === 'MOVE_ROBBER') {
    if (hasPendingDiscards(state)) {
      return { milestone: 3, title: t.tutorial.sevenTitle, text: t.tutorial.sevenText };
    }
    if (state.pendingStealVictimIds.length > 0) {
      return { milestone: 3, title: t.tutorial.stealTitle, text: t.tutorial.stealText };
    }
    const id = best(getLegalRobberHexIds(state), (h) => scoreRobbery(state, h));
    return {
      milestone: 3,
      title: t.tutorial.corsairTitle,
      text: t.tutorial.corsairText,
      ...(id ? { target: { kind: 'hex', id } } : {}),
    };
  }

  if (state.phase === 'ROLL_DICE') {
    return built
      ? { milestone: 3, title: t.tutorial.rollAgain, text: t.tutorial.rollAgainText, focus: 'roll' }
      : { milestone: 2, title: t.tutorial.roll, text: t.tutorial.rollText, focus: 'roll' };
  }

  if (built) {
    return { milestone: 3, title: t.tutorial.endTurn, text: t.tutorial.endTurnText, focus: 'end-turn' };
  }
  if (!canAffordRoad(active)) {
    return { milestone: 2, title: t.tutorial.shortTitle, text: t.tutorial.shortText, focus: 'end-turn' };
  }
  if (!isRouteArmed) {
    return { milestone: 2, title: t.tutorial.buildTitle, text: t.tutorial.buildText, focus: 'road' };
  }
  const id = best(getLegalRoadEdges(state), (e) => scoreRoute(state, e));
  return {
    milestone: 2,
    title: t.tutorial.edgeTitle,
    text: t.tutorial.edgeText,
    ...(id ? { target: { kind: 'edge', id } } : {}),
  };
}

/**
 * Dice for the next roll: first a number that pays the player, then a 7 once they have
 * built. Rivals never roll a 7 before that. `undefined` leaves the dice to chance.
 */
export function getTutorialDice(
  state: GameState,
  progress: TutorialProgress,
  rng: () => number = Math.random,
): (() => number) | undefined {
  if (progress.hasMovedRobber || state.phase !== 'ROLL_DICE') return undefined;

  let total = 7;
  if (getActivePlayer(state).id !== TUTORIAL_PLAYER_ID) {
    while (total === 7) total = 2 + Math.floor(rng() * 6) + Math.floor(rng() * 6);
  } else if (!hasBuilt(state)) {
    const mine = state.board.hexes.filter(
      (hex) =>
        !hex.hasRobber &&
        hex.vertexIds.some((id) => state.buildings[id]?.ownerId === TUTORIAL_PLAYER_ID),
    );
    const id = best(mine.map((hex) => hex.id), (hexId) => getVisiblePips(state.board.hexesById[hexId]));
    total = (id && state.board.hexesById[id].numberToken) || 8;
  }

  const low = Math.max(1, total - 6);
  const high = Math.min(6, total - 1);
  const first = low + Math.floor(rng() * (high - low + 1));
  const rolls = [first, total - first].map((die) => (die - 0.5) / 6);
  return () => rolls.shift() ?? rng();
}
