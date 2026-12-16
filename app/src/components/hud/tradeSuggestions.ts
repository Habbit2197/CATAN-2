import {
  canAfford,
  getEffectiveCityCost,
  getLegalCityVertices,
  getLegalShipEdges,
  getPlayerTradeRatios,
  getRoadCost,
  getShipCost,
  MANEUVER_COST,
  SETTLEMENT_COST,
} from '../../core/gameEngine.ts';
import type { ResourceCost, TradeRatio } from '../../core/gameEngine.ts';
import type { GameState, PlayerState, ResourceType } from '../../core/types.ts';
import { getT } from '../../i18n/index.ts';

export interface QuickTrade {
  readonly give: ResourceType;
  readonly receive: ResourceType;
  readonly ratio: TradeRatio;
  readonly goalLabel: string;
}

const ORDER: readonly ResourceType[] = ['wood', 'brick', 'sheep', 'wheat', 'ore'];

/**
 * One-tap bank/port trades: for each build the player is exactly one card away
 * from, offer to pay the cheapest surplus at the best ratio without eating into that
 * same goal.
 */
export function getQuickTrades(state: GameState, player: PlayerState, limit = 3): QuickTrade[] {
  const t = getT();
  const ratios = getPlayerTradeRatios(state, player.id);
  const hand = player.resources;
  const goals: { readonly label: string; readonly cost: ResourceCost }[] = [
    { label: t.goals.port, cost: SETTLEMENT_COST },
    ...(getLegalCityVertices(state, false).length > 0
      ? [{ label: t.goals.citadel, cost: getEffectiveCityCost(player) }]
      : []),
    { label: t.goals.route, cost: getRoadCost(state, player.id) },
    ...(getLegalShipEdges(state, false).length > 0 ? [{ label: t.goals.ship, cost: getShipCost(state, player.id) }] : []),
    { label: t.goals.maneuver, cost: MANEUVER_COST },
  ];

  const results: QuickTrade[] = [];
  const seen = new Set<string>();
  for (const goal of goals) {
    if (canAfford(hand, goal.cost)) continue;
    const missing = ORDER.filter((res) => (goal.cost[res] ?? 0) > hand[res]);
    const missingCount = missing.reduce((sum, res) => sum + (goal.cost[res] ?? 0) - hand[res], 0);
    if (missingCount !== 1) continue;
    const receive = missing[0];
    const give = ORDER.filter(
      (res) => res !== receive && hand[res] - ratios[res] >= (goal.cost[res] ?? 0),
    ).sort((a, b) => ratios[a] - ratios[b] || hand[b] - hand[a])[0];
    if (!give) continue;
    const key = `${give}>${receive}`;
    if (seen.has(key)) continue;
    seen.add(key);
    results.push({ give, receive, ratio: ratios[give], goalLabel: goal.label });
    if (results.length >= limit) break;
  }
  return results;
}

export interface Dock {
  readonly id: string;
  /** Best rate the player gets here, with captain, enclaves and tide. */
  readonly ratio: number;
  /** null for a dock that takes any resource. */
  readonly resource: ResourceType | null;
  /** Resources the player can hand over here right now; empty when short of cards. */
  readonly gives: readonly ResourceType[];
}

/** The docks a player has a port on, best rate first, without repeating equal ones. */
export function getDocks(state: GameState, player: PlayerState): Dock[] {
  const ratios = getPlayerTradeRatios(state, player.id);
  const ports = state.board.ports.filter((port) =>
    port.vertexIds.some((id) => state.buildings[id]?.ownerId === player.id),
  );
  // Goods with a dock of their own are better handed over there
  const ownDocks = new Set(ports.map((port) => port.resource));
  const docks = new Map<string, Dock>();
  for (const port of ports) {
    const id = `${port.ratio}:${port.resource ?? 'any'}`;
    const accepted = port.resource ? [port.resource] : ORDER.filter((res) => !ownDocks.has(res));
    docks.set(id, {
      id,
      ratio: accepted.length > 0 ? Math.min(...accepted.map((res) => ratios[res])) : port.ratio,
      resource: port.resource,
      gives: accepted.filter((res) => player.resources[res] >= ratios[res]),
    });
  }
  return [...docks.values()].sort((a, b) => a.ratio - b.ratio);
}
