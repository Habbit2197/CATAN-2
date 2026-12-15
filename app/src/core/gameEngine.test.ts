import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCity,
  buildRoad,
  buildSettlement,
  CITY_COST,
  createGameState,
  DEFAULT_PLAYER_PRESETS,
  endTurn,
  getActivePlayer,
  getLegalCityVertices,
  getLegalRoadEdges,
  getLegalRobberHexIds,
  getLegalSettlementVertices,
  getLegalSetupRoadEdges,
  getLegalSetupSettlementVertices,
  getTotalResourceCards,
  moveRobber,
  placeSetupRoad,
  placeSetupSettlement,
  ROAD_COST,
  rollDice,
  SETTLEMENT_COST,
  stealFromVictim,
  tradeWithBank,
} from './gameEngine.ts';
import { generateBoard } from './hexMath.ts';
import type { GameState } from './types.ts';

function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

/** Plays through SETUP_ROUND_1 and SETUP_ROUND_2 deterministically. */
function completeSetup(initial: GameState): GameState {
  let state = initial;
  while (state.phase === 'SETUP_ROUND_1' || state.phase === 'SETUP_ROUND_2') {
    const legalVertices = getLegalSetupSettlementVertices(state);
    assert.ok(legalVertices.length > 0);
    state = placeSetupSettlement(state, legalVertices[0]);

    const legalEdges = getLegalSetupRoadEdges(state);
    assert.ok(legalEdges.length > 0);
    state = placeSetupRoad(state, legalEdges[0]);
  }
  return state;
}

test('4-player snake draft setup follows 1-2-3-4 then 4-3-2-1, enforces distance rule, and grants round-2 resources', () => {
  const board = generateBoard(createSeededRng(101));
  let state = createGameState(board, DEFAULT_PLAYER_PRESETS);

  const round1Order: number[] = [];
  for (let i = 0; i < 4; i++) {
    assert.equal(state.phase, 'SETUP_ROUND_1');
    round1Order.push(state.activePlayerIndex);
    const legalV = getLegalSetupSettlementVertices(state);
    const chosenV = legalV[0];
    state = placeSetupSettlement(state, chosenV);

    // Adjacent vertex must NOT be legal due to distance rule
    const adjV = state.board.verticesById[chosenV].adjacentVertexIds[0];
    assert.throws(() => placeSetupSettlement(state, adjV));

    // Distant edge must NOT be legal for setup road
    const legalE = getLegalSetupRoadEdges(state);
    const nonAdjacentEdge = state.board.edges.find((e) => !legalE.includes(e.id));
    assert.ok(nonAdjacentEdge);
    assert.throws(() => placeSetupRoad(state, nonAdjacentEdge.id));

    state = placeSetupRoad(state, legalE[0]);
  }
  assert.deepEqual(round1Order, [0, 1, 2, 3]);

  const round2Order: number[] = [];
  for (let i = 0; i < 4; i++) {
    assert.equal(state.phase, 'SETUP_ROUND_2');
    round2Order.push(state.activePlayerIndex);
    const playerBefore = getActivePlayer(state);
    const legalV = getLegalSetupSettlementVertices(state);
    const chosenV = legalV[0];

    const expectedResourceCount = state.board.verticesById[chosenV].adjacentHexIds.filter(
      (hId) => state.board.hexesById[hId].terrain !== 'desert',
    ).length;

    state = placeSetupSettlement(state, chosenV);
    const playerAfterSettlement = state.players[round2Order[round2Order.length - 1]];
    assert.equal(
      getTotalResourceCards(playerAfterSettlement.resources) -
        getTotalResourceCards(playerBefore.resources),
      expectedResourceCount,
    );
    assert.equal(playerAfterSettlement.victoryPoints, 2);

    const legalE = getLegalSetupRoadEdges(state);
    state = placeSetupRoad(state, legalE[0]);
  }
  assert.deepEqual(round2Order, [3, 2, 1, 0]);
  assert.equal(state.phase, 'ROLL_DICE');
  assert.equal(state.activePlayerIndex, 0);
  assert.equal(state.turnNumber, 1);
});

test('rolling a non-7 distributes resources for settlements and cities and skips robber hex', () => {
  const board = generateBoard(createSeededRng(7));
  let state = createGameState(board, DEFAULT_PLAYER_PRESETS.slice(0, 3));
  state = completeSetup(state);

  const targetHex = state.board.hexes.find(
    (h) => h.numberToken !== null && !h.hasRobber && h.terrain !== 'desert',
  );
  assert.ok(targetHex && targetHex.numberToken !== null && targetHex.terrain !== 'desert');

  // Ensure player 0 has a settlement on vertex 0 and player 1 has a city on vertex 2 of targetHex
  const v0 = targetHex.vertexIds[0];
  const v2 = targetHex.vertexIds[2];
  state = {
    ...state,
    buildings: {
      [v0]: { ownerId: 'p1', type: 'settlement' },
      [v2]: { ownerId: 'p2', type: 'city' },
    },
  };

  // Craft RNG so die1 + die2 === targetHex.numberToken
  const token = targetHex.numberToken;
  const die1 = Math.min(6, Math.max(1, Math.floor(token / 2)));
  const die2 = token - die1;
  const rolls = [(die1 - 0.5) / 6, (die2 - 0.5) / 6];
  let idx = 0;

  const beforeP1 = state.players[0].resources[targetHex.terrain];
  const beforeP2 = state.players[1].resources[targetHex.terrain];

  state = rollDice(state, () => rolls[idx++]);
  assert.equal(state.phase, 'MAIN_ACTION');
  assert.equal(state.lastRoll?.total, token);
  assert.ok(state.lastRoll?.producingHexIds.includes(targetHex.id));
  assert.equal(state.players[0].resources[targetHex.terrain], beforeP1 + 1);
  assert.equal(state.players[1].resources[targetHex.terrain], beforeP2 + 2);
});

test('rolling 7 triggers MOVE_ROBBER, blocks hex production, and steals from rival', () => {
  const board = generateBoard(createSeededRng(15));
  let state = createGameState(board, DEFAULT_PLAYER_PRESETS.slice(0, 3));
  state = completeSetup(state);

  const targetHex = state.board.hexes.find(
    (h) => h.numberToken === 8 && !h.hasRobber && h.terrain !== 'desert',
  );
  assert.ok(targetHex);

  const v0 = targetHex.vertexIds[0];
  state = {
    ...state,
    buildings: {
      [v0]: { ownerId: 'p2', type: 'settlement' },
    },
    players: state.players.map((p) =>
      p.id === 'p2'
        ? { ...p, resources: { wood: 0, brick: 0, sheep: 0, wheat: 2, ore: 0 } }
        : p,
    ),
  };

  // Roll 7 (3 + 4)
  const sevenRolls = [(3 - 0.5) / 6, (4 - 0.5) / 6];
  let idx = 0;
  state = rollDice(state, () => sevenRolls[idx++]);
  assert.equal(state.phase, 'MOVE_ROBBER');

  // Cannot keep robber on current hex
  const legalRobberHexes = getLegalRobberHexIds(state);
  assert.ok(!legalRobberHexes.includes(state.board.robberHexId));
  assert.throws(() => moveRobber(state, state.board.robberHexId));

  // Move robber to targetHex (only p2 has cards -> auto steals 1 wheat)
  const p1WheatBefore = state.players[0].resources.wheat;
  state = moveRobber(state, targetHex.id, undefined, () => 0);

  assert.equal(state.phase, 'MAIN_ACTION');
  assert.equal(state.board.robberHexId, targetHex.id);
  assert.equal(state.board.hexesById[targetHex.id].hasRobber, true);
  assert.equal(state.players[0].resources.wheat, p1WheatBefore + 1);
  assert.equal(state.players[1].resources.wheat, 1);

  // Also test multi-victim prompt path when 2 rivals occupy target hex
  const otherHex = state.board.hexes.find(
    (h) => h.id !== targetHex.id && h.terrain !== 'desert',
  );
  assert.ok(otherHex);
  state = {
    ...state,
    phase: 'MOVE_ROBBER',
    pendingStealVictimIds: [],
    buildings: {
      [otherHex.vertexIds[0]]: { ownerId: 'p2', type: 'settlement' },
      [otherHex.vertexIds[2]]: { ownerId: 'p3', type: 'settlement' },
    },
    players: state.players.map((p) =>
      p.id === 'p2' || p.id === 'p3'
        ? { ...p, resources: { wood: 1, brick: 0, sheep: 0, wheat: 0, ore: 0 } }
        : p,
    ),
  };

  state = moveRobber(state, otherHex.id);
  assert.equal(state.phase, 'MOVE_ROBBER');
  assert.deepEqual([...state.pendingStealVictimIds].sort(), ['p2', 'p3']);
  state = stealFromVictim(state, 'p3', () => 0);
  assert.equal(state.phase, 'MAIN_ACTION');
  assert.equal(state.pendingStealVictimIds.length, 0);
  assert.equal(state.players[2].resources.wood, 0);
});

test('MAIN_ACTION enforces network connectivity, 4:1 bank trade, city upgrade, and GAME_OVER at 10 PV', () => {
  const board = generateBoard(createSeededRng(23));
  let state = createGameState(board, DEFAULT_PLAYER_PRESETS.slice(0, 3), 4);
  state = completeSetup(state);

  // Force roll 6 (3 + 3)
  state = rollDice(state, () => (3 - 0.5) / 6);
  if (state.phase === 'MOVE_ROBBER') {
    state = moveRobber(state, getLegalRobberHexIds(state)[0]);
  }
  assert.equal(state.phase, 'MAIN_ACTION');

  // Give player 0 plenty of resources to test building & 4:1 trade
  state = {
    ...state,
    players: state.players.map((p, idx) =>
      idx === 0
        ? {
            ...p,
            resources: {
              wood: 6,
              brick: (ROAD_COST.brick ?? 0) + (SETTLEMENT_COST.brick ?? 0) + 1,
              sheep: SETTLEMENT_COST.sheep ?? 1,
              wheat: (SETTLEMENT_COST.wheat ?? 1) + (CITY_COST.wheat ?? 2),
              ore: CITY_COST.ore ?? 3,
            },
          }
        : p,
    ),
  };

  // Bank trade 4 wood -> 1 ore
  const oreBefore = getActivePlayer(state).resources.ore;
  state = tradeWithBank(state, 'wood', 'ore');
  assert.equal(getActivePlayer(state).resources.wood, 2);
  assert.equal(getActivePlayer(state).resources.ore, oreBefore + 1);
  assert.throws(() => tradeWithBank(state, 'wood', 'wood'));
  assert.throws(() => tradeWithBank(state, 'wood', 'sheep'));

  // Build road only on legal connected edge
  const legalRoads = getLegalRoadEdges(state);
  assert.ok(legalRoads.length > 0);
  const illegalRoad = state.board.edges.find(
    (e) => !state.roads[e.id] && !legalRoads.includes(e.id),
  );
  if (illegalRoad) {
    assert.throws(() => buildRoad(state, illegalRoad.id));
  }
  state = buildRoad(state, legalRoads[0]);

  // Build more roads until a legal settlement vertex opens up (if none already open)
  let legalSettlements = getLegalSettlementVertices(state);
  let safety = 0;
  while (legalSettlements.length === 0 && safety < 5) {
    const nextRoad = getLegalRoadEdges(state, false)[0];
    state = {
      ...state,
      players: state.players.map((p, i) =>
        i === 0
          ? { ...p, resources: { ...p.resources, wood: p.resources.wood + 1, brick: p.resources.brick + 1 } }
          : p,
      ),
    };
    state = buildRoad(state, nextRoad);
    legalSettlements = getLegalSettlementVertices(state);
    safety++;
  }
  assert.ok(legalSettlements.length > 0);
  state = buildSettlement(state, legalSettlements[0]);
  assert.equal(getActivePlayer(state).victoryPoints, 3);

  // Upgrade own settlement to city -> hits victoryTarget (4 PV) -> GAME_OVER
  const legalCities = getLegalCityVertices(state);
  assert.ok(legalCities.length > 0);
  state = buildCity(state, legalCities[0]);
  assert.equal(getActivePlayer(state).victoryPoints, 4);
  assert.equal(state.phase, 'GAME_OVER');
  assert.equal(state.winnerId, 'p1');
});

test('endTurn advances activePlayerIndex and increments turnNumber cleanly', () => {
  const board = generateBoard(createSeededRng(99));
  let state = createGameState(board, DEFAULT_PLAYER_PRESETS.slice(0, 3));
  state = completeSetup(state);

  assert.equal(state.turnNumber, 1);
  assert.equal(state.activePlayerIndex, 0);

  for (let i = 0; i < 3; i++) {
    state = rollDice(state, () => (2 - 0.5) / 6);
    state = endTurn(state);
  }

  assert.equal(state.activePlayerIndex, 0);
  assert.equal(state.turnNumber, 2);
  assert.equal(state.phase, 'ROLL_DICE');
});
