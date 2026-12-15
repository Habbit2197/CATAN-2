import {
  acceptPlayerTrade,
  buildCity,
  buildRoad,
  buildSettlement,
  buyManeuverCard,
  canAfford,
  counterPlayerTrade,
  createEmptyHand,
  endTurn,
  getActivePlayer,
  getEffectiveCityCost,
  getLegalCityVertices,
  getLegalRoadEdges,
  getLegalRobberHexIds,
  getLegalSettlementVertices,
  getLegalSetupRoadEdges,
  getLegalSetupSettlementVertices,
  getPlayableManeuverCards,
  getPlayerTradeRatio,
  getRobberStealVictims,
  getTotalResourceCards,
  MANEUVER_COST,
  moveRobber,
  placeSetupRoad,
  placeSetupSettlement,
  playManeuverCard,
  redeemTideTokens,
  rejectPlayerTrade,
  ROAD_COST,
  rollDice,
  SETTLEMENT_COST,
  stealFromVictim,
  TIDE_TRADE_COST,
  tradeWithBank,
} from './gameEngine.ts';
import type { ResourceCost } from './gameEngine.ts';
import { getProbabilityPips } from './hexMath.ts';
import type { GameState, PlayerState, ResourceHand, ResourceType } from './types.ts';

export type BotAction =
  | { readonly type: 'place_setup_settlement'; readonly vertexId: string }
  | { readonly type: 'place_setup_road'; readonly edgeId: string }
  | { readonly type: 'roll_dice' }
  | { readonly type: 'move_robber'; readonly hexId: string }
  | {
      readonly type: 'steal_from_victim';
      readonly victimId: string;
      readonly chosenResource?: ResourceType;
    }
  | { readonly type: 'build_city'; readonly vertexId: string }
  | { readonly type: 'build_settlement'; readonly vertexId: string }
  | { readonly type: 'build_road'; readonly edgeId: string }
  | { readonly type: 'buy_maneuver' }
  | {
      readonly type: 'play_maneuver';
      readonly cardId: string;
      readonly resources?: readonly [ResourceType, ResourceType];
      readonly resource?: ResourceType;
    }
  | {
      readonly type: 'trade_bank';
      readonly giveResource: ResourceType;
      readonly receiveResource: ResourceType;
    }
  | { readonly type: 'redeem_tide'; readonly receiveResource: ResourceType }
  | { readonly type: 'end_turn' };

const RESOURCE_ORDER: readonly ResourceType[] = [
  'wood',
  'brick',
  'sheep',
  'wheat',
  'ore',
];

function scoreVertex(state: GameState, vertexId: string): number {
  const vertex = state.board.verticesById[vertexId];
  if (!vertex) {
    return -Infinity;
  }

  let score = 0;
  const distinctTerrains = new Set<string>();

  for (const hexId of vertex.adjacentHexIds) {
    const hex = state.board.hexesById[hexId];
    if (!hex) {
      continue;
    }
    score += getProbabilityPips(hex.numberToken);
    if (hex.terrain !== 'desert') {
      distinctTerrains.add(hex.terrain);
    }
  }

  score += distinctTerrains.size * 1.6;

  for (const port of state.board.ports) {
    if (port.vertexIds.includes(vertexId)) {
      score += port.ratio === 2 ? 2.2 : 1.5;
    }
  }

  return score;
}

function scoreRoadEdge(state: GameState, edgeId: string, botId: string): number {
  const edge = state.board.edgesById[edgeId];
  if (!edge) {
    return -Infinity;
  }
  let best = 0;
  for (const vId of edge.vertexIds) {
    const building = state.buildings[vId];
    if (building && building.ownerId === botId) {
      continue;
    }
    const v = state.board.verticesById[vId];
    if (!v) {
      continue;
    }
    const canEverSettleHere =
      !building && v.adjacentVertexIds.every((adj) => !state.buildings[adj]);
    best = Math.max(
      best,
      scoreVertex(state, vId) + (canEverSettleHere ? 4 : 0),
    );
  }
  return best;
}

function findMissingResourcesForCost(
  hand: ResourceHand,
  cost: ResourceCost,
): ResourceType[] {
  const missing: ResourceType[] = [];
  for (const res of RESOURCE_ORDER) {
    const needed = (cost[res] ?? 0) - hand[res];
    for (let i = 0; i < needed; i++) {
      missing.push(res);
    }
  }
  return missing;
}

function chooseNeededResource(state: GameState): ResourceType {
  const active = getActivePlayer(state);
  const cityCost = getEffectiveCityCost(active);
  const hasSettlementToUpgrade =
    getLegalCityVertices(state, false).length > 0;
  const targetCosts: readonly ResourceCost[] = hasSettlementToUpgrade
    ? [cityCost, SETTLEMENT_COST, ROAD_COST, MANEUVER_COST]
    : [SETTLEMENT_COST, ROAD_COST, cityCost, MANEUVER_COST];

  for (const cost of targetCosts) {
    const missing = findMissingResourcesForCost(active.resources, cost);
    if (missing.length > 0) {
      return missing[0];
    }
  }
  return 'wheat';
}

function chooseBestTradeForGoal(
  state: GameState,
): { readonly give: ResourceType; readonly receive: ResourceType } | null {
  const active = getActivePlayer(state);
  const cityCost = getEffectiveCityCost(active);
  const candidateGoals: readonly ResourceCost[] =
    getLegalCityVertices(state, false).length > 0
      ? [cityCost, SETTLEMENT_COST, ROAD_COST]
      : [SETTLEMENT_COST, ROAD_COST, MANEUVER_COST];

  for (const goal of candidateGoals) {
    if (canAfford(active.resources, goal)) {
      continue;
    }
    const missing = findMissingResourcesForCost(active.resources, goal);
    if (missing.length !== 1) {
      continue;
    }
    const receive = missing[0];

    for (const give of RESOURCE_ORDER) {
      if (give === receive) {
        continue;
      }
      const ratio = getPlayerTradeRatio(state, active.id, give);
      const keepRequired = goal[give] ?? 0;
      if (active.resources[give] - ratio >= keepRequired) {
        return { give, receive };
      }
    }
  }

  return null;
}

function isRobberBlockingPlayer(state: GameState, playerId: string): boolean {
  const robberHex = state.board.hexesById[state.board.robberHexId];
  if (!robberHex) {
    return false;
  }
  return robberHex.vertexIds.some(
    (vId) => state.buildings[vId]?.ownerId === playerId,
  );
}

/**
 * Pure decision function for an AI bot player based on the current GameState.
 */
export function decideBotAction(state: GameState): BotAction | null {
  if (state.phase === 'GAME_OVER') {
    return null;
  }

  const active = getActivePlayer(state);

  if (state.phase === 'SETUP_ROUND_1' || state.phase === 'SETUP_ROUND_2') {
    if (state.setupStep === 'SETTLEMENT') {
      const legal = getLegalSetupSettlementVertices(state);
      if (legal.length === 0) {
        return null;
      }
      const bestVertex = [...legal].sort(
        (a, b) => scoreVertex(state, b) - scoreVertex(state, a),
      )[0];
      return { type: 'place_setup_settlement', vertexId: bestVertex };
    }

    const legalEdges = getLegalSetupRoadEdges(state);
    if (legalEdges.length === 0) {
      return null;
    }
    const bestEdge = [...legalEdges].sort(
      (a, b) => scoreRoadEdge(state, b, active.id) - scoreRoadEdge(state, a, active.id),
    )[0];
    return { type: 'place_setup_road', edgeId: bestEdge };
  }

  if (state.phase === 'ROLL_DICE') {
    const playable = getPlayableManeuverCards(state);
    const knight = playable.find((c) => c.type === 'knight');
    if (knight && isRobberBlockingPlayer(state, active.id)) {
      return { type: 'play_maneuver', cardId: knight.id };
    }
    return { type: 'roll_dice' };
  }

  if (state.phase === 'MOVE_ROBBER') {
    if (state.pendingStealVictimIds.length > 0) {
      const sortedVictims = [...state.pendingStealVictimIds].sort((aId, bId) => {
        const pA = state.players.find((p) => p.id === aId);
        const pB = state.players.find((p) => p.id === bId);
        const vpDiff = (pB?.victoryPoints ?? 0) - (pA?.victoryPoints ?? 0);
        if (vpDiff !== 0) {
          return vpDiff;
        }
        return (
          (pB ? getTotalResourceCards(pB.resources) : 0) -
          (pA ? getTotalResourceCards(pA.resources) : 0)
        );
      });
      const victimId = sortedVictims[0];
      if (active.captainId === 'lookout') {
        const victim = state.players.find((p) => p.id === victimId);
        const available = victim
          ? RESOURCE_ORDER.filter((r) => victim.resources[r] > 0)
          : [];
        const preferred = chooseNeededResource(state);
        const chosenResource = available.includes(preferred)
          ? preferred
          : available[0];
        return { type: 'steal_from_victim', victimId, chosenResource };
      }
      return { type: 'steal_from_victim', victimId };
    }

    const legalHexes = getLegalRobberHexIds(state);
    if (legalHexes.length === 0) {
      return null;
    }
    const scoredHexes = [...legalHexes].sort((aId, bId) => {
      const scoreHex = (hId: string): number => {
        const hex = state.board.hexesById[hId];
        if (!hex) return -Infinity;
        let touchesSelf = false;
        let rivalScore = 0;
        for (const vId of hex.vertexIds) {
          const building = state.buildings[vId];
          if (!building) continue;
          if (building.ownerId === active.id) {
            touchesSelf = true;
          } else {
            const rival = state.players.find((p) => p.id === building.ownerId);
            rivalScore +=
              (building.type === 'city' ? 2 : 1) *
              (1 + (rival?.victoryPoints ?? 0));
          }
        }
        const victims = getRobberStealVictims(state, hId).length;
        return (
          (rivalScore + victims * 3) * (getProbabilityPips(hex.numberToken) + 1) -
          (touchesSelf ? 200 : 0)
        );
      };
      return scoreHex(bId) - scoreHex(aId);
    });
    return { type: 'move_robber', hexId: scoredHexes[0] };
  }

  // MAIN_ACTION
  if (state.freeRoadsRemaining > 0) {
    const freeEdges = getLegalRoadEdges(state, false);
    if (freeEdges.length > 0) {
      const bestEdge = [...freeEdges].sort(
        (a, b) => scoreRoadEdge(state, b, active.id) - scoreRoadEdge(state, a, active.id),
      )[0];
      return { type: 'build_road', edgeId: bestEdge };
    }
  }

  const legalCities = getLegalCityVertices(state);
  if (legalCities.length > 0) {
    const bestCity = [...legalCities].sort(
      (a, b) => scoreVertex(state, b) - scoreVertex(state, a),
    )[0];
    return { type: 'build_city', vertexId: bestCity };
  }

  const legalSettlements = getLegalSettlementVertices(state);
  if (legalSettlements.length > 0) {
    const bestSettlement = [...legalSettlements].sort(
      (a, b) => scoreVertex(state, b) - scoreVertex(state, a),
    )[0];
    return { type: 'build_settlement', vertexId: bestSettlement };
  }

  // Play an advantageous maneuver card if allowed this turn
  const playableCards = getPlayableManeuverCards(state);
  if (playableCards.length > 0) {
    const abundance = playableCards.find((c) => c.type === 'year_of_plenty');
    if (abundance) {
      const r1 = chooseNeededResource(state);
      const r2 = chooseNeededResource(state);
      return {
        type: 'play_maneuver',
        cardId: abundance.id,
        resources: [r1, r2],
      };
    }

    const roadCard = playableCards.find((c) => c.type === 'road_building');
    if (roadCard && getLegalRoadEdges(state, false).length > 0) {
      return { type: 'play_maneuver', cardId: roadCard.id };
    }

    const monopoly = playableCards.find((c) => c.type === 'monopoly');
    if (monopoly) {
      const bestRes = [...RESOURCE_ORDER].sort((a, b) => {
        const sum = (res: ResourceType) =>
          state.players.reduce(
            (acc, p) => (p.id === active.id ? acc : acc + p.resources[res]),
            0,
          );
        return sum(b) - sum(a);
      })[0];
      return { type: 'play_maneuver', cardId: monopoly.id, resource: bestRes };
    }

    const knight = playableCards.find((c) => c.type === 'knight');
    if (
      knight &&
      (isRobberBlockingPlayer(state, active.id) || active.knightsPlayed >= 2)
    ) {
      return { type: 'play_maneuver', cardId: knight.id };
    }
  }

  // Redeem Tide Tokens if >= 3 to progress toward next build
  if (active.tideTokens >= TIDE_TRADE_COST) {
    return {
      type: 'redeem_tide',
      receiveResource: chooseNeededResource(state),
    };
  }

  // Trade with bank/ports only when it immediately unlocks a build goal
  const smartTrade = chooseBestTradeForGoal(state);
  if (smartTrade) {
    return {
      type: 'trade_bank',
      giveResource: smartTrade.give,
      receiveResource: smartTrade.receive,
    };
  }

  // Build road if expanding network toward open settlement or Longest Road
  const legalRoads = getLegalRoadEdges(state);
  if (
    legalRoads.length > 0 &&
    (active.stats.roadsBuilt < 6 || getLegalSettlementVertices(state, false).length === 0)
  ) {
    const bestEdge = [...legalRoads].sort(
      (a, b) => scoreRoadEdge(state, b, active.id) - scoreRoadEdge(state, a, active.id),
    )[0];
    return { type: 'build_road', edgeId: bestEdge };
  }

  // Buy maneuver card if affordable
  if (state.maneuverDeck.length > 0 && canAfford(active.resources, MANEUVER_COST)) {
    return { type: 'buy_maneuver' };
  }

  return { type: 'end_turn' };
}

export function executeBotAction(
  state: GameState,
  action: BotAction,
  rng: () => number = Math.random,
): GameState {
  switch (action.type) {
    case 'place_setup_settlement':
      return placeSetupSettlement(state, action.vertexId);
    case 'place_setup_road':
      return placeSetupRoad(state, action.edgeId);
    case 'roll_dice':
      return rollDice(state, rng);
    case 'move_robber':
      return moveRobber(state, action.hexId, undefined, rng);
    case 'steal_from_victim':
      return stealFromVictim(
        state,
        action.victimId,
        rng,
        action.chosenResource,
      );
    case 'build_city':
      return buildCity(state, action.vertexId);
    case 'build_settlement':
      return buildSettlement(state, action.vertexId);
    case 'build_road':
      return buildRoad(state, action.edgeId);
    case 'buy_maneuver':
      return buyManeuverCard(state);
    case 'play_maneuver':
      return playManeuverCard(state, action.cardId, {
        resources: action.resources,
        resource: action.resource,
      });
    case 'trade_bank':
      return tradeWithBank(state, action.giveResource, action.receiveResource);
    case 'redeem_tide':
      return redeemTideTokens(state, action.receiveResource);
    case 'end_turn':
      return endTurn(state);
  }
}

export function stepBot(
  state: GameState,
  rng: () => number = Math.random,
): GameState {
  const action = decideBotAction(state);
  if (!action) {
    return state;
  }
  return executeBotAction(state, action, rng);
}

export function runBotTurn(
  state: GameState,
  rng: () => number = Math.random,
  maxSteps: number = 20,
): GameState {
  let current = state;
  const initialPlayerIndex = current.activePlayerIndex;
  let steps = 0;

  while (
    current.phase !== 'GAME_OVER' &&
    current.activePlayerIndex === initialPlayerIndex &&
    steps < maxSteps
  ) {
    const next = stepBot(current, rng);
    if (next === current) {
      break;
    }
    current = next;
    steps += 1;
  }

  return current;
}

export type BotTradeDecision =
  | { readonly type: 'accept' }
  | { readonly type: 'reject' }
  | {
      readonly type: 'counter';
      readonly offering: ResourceHand;
      readonly requesting: ResourceHand;
    };

function getPrimaryGoalForPlayer(
  state: GameState,
  player: PlayerState,
): ResourceCost {
  const hasSettlement = Object.values(state.buildings).some(
    (b) => b.ownerId === player.id && b.type === 'settlement',
  );
  return hasSettlement ? getEffectiveCityCost(player) : SETTLEMENT_COST;
}

function countMissingForCost(hand: ResourceHand, cost: ResourceCost): number {
  let missing = 0;
  for (const res of RESOURCE_ORDER) {
    const diff = (cost[res] ?? 0) - hand[res];
    if (diff > 0) {
      missing += diff;
    }
  }
  return missing;
}

/**
 * Evaluates whether an AI bot accepts, rejects, or counters an active trade offer
 * based on its current construction goals.
 */
export function decideBotTradeResponse(
  state: GameState,
  botId: string,
): BotTradeDecision {
  const offer = state.activeTradeOffer;
  if (!offer) {
    return { type: 'reject' };
  }
  const bot = state.players.find((p) => p.id === botId);
  if (!bot || !canAfford(bot.resources, offer.requesting)) {
    return { type: 'reject' };
  }

  const totalOffered = getTotalResourceCards(offer.offering);
  const totalRequested = getTotalResourceCards(offer.requesting);

  const afterHand: ResourceHand = {
    wood: bot.resources.wood + offer.offering.wood - offer.requesting.wood,
    brick: bot.resources.brick + offer.offering.brick - offer.requesting.brick,
    sheep: bot.resources.sheep + offer.offering.sheep - offer.requesting.sheep,
    wheat: bot.resources.wheat + offer.offering.wheat - offer.requesting.wheat,
    ore: bot.resources.ore + offer.offering.ore - offer.requesting.ore,
  };

  const goal = getPrimaryGoalForPlayer(state, bot);
  const missingBefore = countMissingForCost(bot.resources, goal);
  const missingAfter = countMissingForCost(afterHand, goal);

  // Accept immediately if it completes or advances the build goal favorably
  if (missingAfter === 0 && missingBefore > 0) {
    return { type: 'accept' };
  }
  if (missingAfter < missingBefore && totalOffered >= totalRequested) {
    return { type: 'accept' };
  }
  if (totalOffered > totalRequested && missingAfter <= missingBefore) {
    return { type: 'accept' };
  }

  // Try a 1:1 counter-offer if not already countered and bot sees a useful offered card
  if (!offer.isCounter) {
    const wantedFromOffer = RESOURCE_ORDER.find(
      (res) => offer.offering[res] > 0 && (goal[res] ?? 0) > bot.resources[res],
    );
    const surplusToGive = RESOURCE_ORDER.find(
      (res) =>
        res !== wantedFromOffer &&
        bot.resources[res] > (goal[res] ?? 0) &&
        offer.offering[res] === 0,
    );
    if (wantedFromOffer && surplusToGive) {
      return {
        type: 'counter',
        offering: { ...createEmptyHand(), [surplusToGive]: 1 },
        requesting: { ...createEmptyHand(), [wantedFromOffer]: 1 },
      };
    }
  }

  return { type: 'reject' };
}

export function getNextPendingBotTradeResponder(
  state: GameState,
): PlayerState | null {
  const offer = state.activeTradeOffer;
  if (!offer || state.phase !== 'MAIN_ACTION') {
    return null;
  }
  for (const player of state.players) {
    if (!player.isBot || player.id === offer.fromPlayerId) {
      continue;
    }
    if (offer.toPlayerId !== null && offer.toPlayerId !== player.id) {
      continue;
    }
    if (offer.rejectedByPlayerIds.includes(player.id)) {
      continue;
    }
    return player;
  }
  return null;
}

export function respondBotToTradeOffer(
  state: GameState,
  botId: string,
): GameState {
  const decision = decideBotTradeResponse(state, botId);
  if (decision.type === 'accept') {
    return acceptPlayerTrade(state, botId);
  }
  if (decision.type === 'counter') {
    return counterPlayerTrade(
      state,
      botId,
      decision.offering,
      decision.requesting,
    );
  }
  return rejectPlayerTrade(state, botId);
}
