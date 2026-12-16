import {
  canAfford,
  getEffectiveCityCost,
  getLegalCityVertices,
  getPlayerTradeRatios,
  MANEUVER_COST,
  ROAD_COST,
  SETTLEMENT_COST,
} from '../../core/gameEngine.ts';
import type { ResourceCost } from '../../core/gameEngine.ts';
import type { GameState, PlayerState, ResourceType } from '../../core/types.ts';

export interface QuickTrade {
  readonly give: ResourceType;
  readonly receive: ResourceType;
  readonly ratio: 2 | 3 | 4;
  readonly goalLabel: string;
}

const ORDER: readonly ResourceType[] = ['wood', 'brick', 'sheep', 'wheat', 'ore'];

/**
 * One-tap bank/port trades: for each build the player is exactly one card away
 * from, offer to pay the cheapest surplus at the best ratio (2:1 port, 3:1 port
 * or captain, 4:1 bank) without eating into that same goal.
 */
export function getQuickTrades(state: GameState, player: PlayerState, limit = 3): QuickTrade[] {
  const ratios = getPlayerTradeRatios(state, player.id);
  const hand = player.resources;
  const goals: { readonly label: string; readonly cost: ResourceCost }[] = [
    { label: 'Puerto', cost: SETTLEMENT_COST },
    ...(getLegalCityVertices(state, false).length > 0
      ? [{ label: 'Ciudadela', cost: getEffectiveCityCost(player) }]
      : []),
    { label: 'Ruta', cost: ROAD_COST },
    { label: 'Maniobra', cost: MANEUVER_COST },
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
