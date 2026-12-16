import { describe, expect, it } from 'vitest';
import { getNextPendingBotDiscarder, respondBotDiscard, stepBot } from './botPlayer.ts';
import { CAPTAIN_ORDER } from './captains.ts';
import type { CaptainId } from './captains.ts';
import {
  buildRoad,
  buildSettlement,
  createEmptyHand,
  createGameState,
  DEFAULT_PLAYER_PRESETS,
  endTurn,
  filterStateForPlayer,
  getLegalRobberHexIds,
  getPlayableManeuverCards,
  getPlayerTradeRatio,
  getTotalResourceCards,
  moveRobber,
  placeSetupRoad,
  placeSetupSettlement,
  playManeuverCard,
  rollDice,
  tradeWithBank,
} from './gameEngine.ts';
import { MAP_MODES, normalizeGameOptions } from './gameOptions.ts';
import { areHexesAdjacent, generateBoard, getVertexPips, hexDistance, isRedNumber } from './hexMath.ts';
import type { GameState, HexTile, MapMode, PlayerState, ResourceHand } from './types.ts';

function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const CENTRE = { q: 0, r: 0, s: 0 };
const ring = (hex: HexTile) => hexDistance(hex.coord, CENTRE);
const RICH: ResourceHand = { wood: 9, brick: 9, sheep: 9, wheat: 9, ore: 9 };

function newGame(mode: MapMode, captainId: CaptainId = 'forger', seed = 3): GameState {
  return createGameState(
    generateBoard(seeded(seed), mode),
    DEFAULT_PLAYER_PRESETS.slice(0, 3).map((p, i) => (i === 0 ? { ...p, captainId } : p)),
    10,
    seeded(seed),
  );
}

const patchMe = (state: GameState, patch: Partial<PlayerState>): GameState => ({
  ...state,
  players: state.players.map((p, i) => (i === 0 ? { ...p, ...patch } : p)),
});

const diceFor = (total: number) => {
  const first = Math.max(1, total - 6);
  const values = [first, total - first].map((die) => (die - 0.5) / 6);
  return () => values.shift() ?? 0;
};

/** A rim tile, and an inner tile sharing an edge with it. */
function findRimEdge(state: GameState) {
  const edge = state.board.edges.find(
    (e) =>
      e.adjacentHexIds.length === 2 &&
      e.adjacentHexIds.filter((id) => state.board.hexesById[id].isHidden).length === 1,
  )!;
  const rim = edge.adjacentHexIds.map((id) => state.board.hexesById[id]).find((h) => h.isHidden)!;
  return { edge, rim };
}

describe('map options', () => {
  it('accepts every scenario and rejects unknown ones', () => {
    for (const mapMode of MAP_MODES) {
      expect(normalizeGameOptions({ mapMode }).mapMode).toBe(mapMode);
    }
    expect(normalizeGameOptions({ mapMode: 'atlantis' }).mapMode).toBe('balanced');
  });

  it('leaves the classic maps without fog, water or rich tiles', () => {
    for (const mode of ['balanced', 'random'] as const) {
      const { hexes } = generateBoard(seeded(1), mode);
      expect(hexes.some((h) => h.isHidden || h.isSea || h.isRich)).toBe(false);
    }
  });
});

describe('Niebla de Alta Mar', () => {
  it('hides the 12 outer tiles, all productive, with the corsair in sight', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const { hexes } = generateBoard(seeded(seed), 'fog');
      expect(hexes.filter((h) => h.isHidden).map(ring)).toEqual(Array(12).fill(2));
      expect(hexes.filter((h) => h.isHidden && h.terrain === 'desert')).toEqual([]);
      expect(hexes.filter((h) => h.hasRobber)).toHaveLength(1);
      const reds = hexes.filter((h) => isRedNumber(h.numberToken));
      expect(reds).toHaveLength(4);
      expect(reds.some((a) => reds.some((b) => areHexesAdjacent(a.coord, b.coord)))).toBe(false);
    }
  });

  it('reveals the tile beside a new route and pays its resource once', () => {
    const base = newGame('fog');
    const { edge, rim } = findRimEdge(base);
    let state: GameState = {
      ...patchMe(base, { resources: RICH }),
      phase: 'MAIN_ACTION',
      buildings: { [edge.vertexIds[0]]: { ownerId: 'p1', type: 'settlement' } },
    };
    state = buildRoad(state, edge.id);
    const found = state.board.hexesById[rim.id];
    expect(found.isHidden).toBeUndefined();
    expect(state.board.hexes.find((h) => h.id === rim.id)).toBe(found);
    expect(state.board.hexes.filter((h) => h.isHidden)).toHaveLength(11);
    expect(state.lastDiscovery).toMatchObject({ playerId: 'p1', hexIds: [rim.id] });
    // 45 cards - 2 for the route + 1 for the discovery
    expect(getTotalResourceCards(state.players[0].resources)).toBe(44);
    const cost = rim.terrain === 'wood' || rim.terrain === 'brick' ? 1 : 0;
    expect(state.players[0].resources[rim.terrain as 'wood']).toBe(10 - cost);

    const discoveryId = state.lastDiscovery!.id;
    const other = state.board.hexesById[rim.id].edgeIds.find(
      (id) =>
        id !== edge.id &&
        state.board.edgesById[id].vertexIds.some((v) => edge.vertexIds.includes(v)) &&
        !state.board.edgesById[id].adjacentHexIds.some((h) => state.board.hexesById[h].isHidden),
    );
    if (other) expect(buildRoad(state, other).lastDiscovery!.id).toBe(discoveryId);
  });

  it('reveals every tile around a new port', () => {
    const base = newGame('fog');
    const vertex = base.board.vertices.find(
      (v) => v.adjacentHexIds.filter((id) => base.board.hexesById[id].isHidden).length === 2,
    )!;
    const state = buildSettlement(
      {
        ...patchMe(base, { resources: RICH }),
        phase: 'MAIN_ACTION',
        roads: { [vertex.adjacentEdgeIds[0]]: 'p1' },
      },
      vertex.id,
    );
    expect(state.lastDiscovery?.hexIds).toHaveLength(2);
    expect(getTotalResourceCards(state.players[0].resources)).toBe(45 - 4 + 2);
  });

  it('pays in both opening rounds, never twice for the same tile', () => {
    const base = newGame('fog');
    const vertex = base.board.vertices.find(
      (v) => v.adjacentHexIds.length === 3 && v.adjacentHexIds.every((id) => base.board.hexesById[id].terrain !== 'desert') &&
        v.adjacentHexIds.some((id) => base.board.hexesById[id].isHidden),
    )!;
    const hidden = vertex.adjacentHexIds.filter((id) => base.board.hexesById[id].isHidden).length;
    const first = placeSetupSettlement(base, vertex.id);
    expect(getTotalResourceCards(first.players[0].resources)).toBe(hidden);
    const second = placeSetupSettlement({ ...base, phase: 'SETUP_ROUND_2' }, vertex.id);
    expect(getTotalResourceCards(second.players[0].resources)).toBe(3);
    expect(second.lastDiscovery?.hexIds).toHaveLength(hidden);

    // The opening route hands the turn over, but the find belongs to whoever drew it
    const edgeId = vertex.adjacentEdgeIds[0];
    const routed = placeSetupRoad(first, edgeId);
    expect(routed.activePlayerIndex).toBe(1);
    expect(routed.board.edgesById[edgeId].adjacentHexIds.some((id) => routed.board.hexesById[id].isHidden)).toBe(false);
    expect(getTotalResourceCards(routed.players[1].resources)).toBe(0);
  });

  it('gives nothing away about hidden tiles: view, dice and corsair', () => {
    const base = newGame('fog');
    const hidden = base.board.hexes.filter((h) => h.isHidden);
    const view = filterStateForPlayer(base, 'p1');
    for (const { id } of hidden) {
      expect(view.board.hexesById[id]).toMatchObject({ terrain: 'desert', numberToken: null, isHidden: true });
    }
    expect(view.board.hexes.filter((h) => h.isHidden && h.numberToken !== null)).toEqual([]);
    expect(base.board.hexes.filter((h) => h.isHidden && h.numberToken !== null)).toHaveLength(12);

    for (const total of [2, 3, 4, 5, 6, 8, 9, 10, 11, 12]) {
      const rolled = rollDice({ ...base, phase: 'ROLL_DICE' }, diceFor(total));
      expect(rolled.lastRoll?.total).toBe(total);
      expect(rolled.lastRoll?.producingHexIds.some((id) => hidden.some((h) => h.id === id))).toBe(false);
    }
    const robbing: GameState = { ...base, phase: 'MOVE_ROBBER' };
    expect(getLegalRobberHexIds(robbing)).toHaveLength(6);
    expect(() => moveRobber(robbing, hidden[0].id)).toThrow(/niebla/);
  });
});

describe('Isla de Obsidiana', () => {
  it('has a rich red volcano, a barren ring and a productive outer ring', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const { hexes, robberHexId, hexesById } = generateBoard(seeded(seed), 'obsidian_isle');
      const centre = hexes.filter((h) => ring(h) === 0);
      expect(centre).toHaveLength(1);
      expect(centre[0]).toMatchObject({ terrain: 'ore', isRich: true });
      expect(isRedNumber(centre[0].numberToken)).toBe(true);

      const inner = hexes.filter((h) => ring(h) === 1);
      expect(inner.every((h) => h.terrain === 'desert' && h.numberToken === null)).toBe(true);
      expect(inner.filter((h) => h.isSea)).toHaveLength(4);

      const outer = hexes.filter((h) => ring(h) === 2);
      expect(outer.every((h) => h.terrain !== 'desert' && h.numberToken !== null)).toBe(true);
      expect(outer.filter((h) => h.terrain === 'ore').map((h) => h.numberToken)).toEqual([3]);
      const reds = hexes.filter((h) => isRedNumber(h.numberToken));
      expect(reds.some((a) => reds.some((b) => areHexesAdjacent(a.coord, b.coord)))).toBe(false);

      expect(hexes.filter((h) => h.hasRobber).map((h) => h.id)).toEqual([robberHexId]);
      expect(hexesById[robberHexId].isSea).toBeUndefined();
    }
  });

  it('terminates with a degenerate generator', () => {
    expect(generateBoard(() => 0.4, 'obsidian_isle').hexes).toHaveLength(19);
  });

  it('pays double at the centre', () => {
    const base = newGame('obsidian_isle');
    const centre = base.board.hexes.find((h) => h.isRich)!;
    const buildings = {
      [centre.vertexIds[0]]: { ownerId: 'p1', type: 'settlement' },
      [centre.vertexIds[2]]: { ownerId: 'p2', type: 'city' },
    } as const;
    const rolled = rollDice({ ...base, phase: 'ROLL_DICE', buildings }, diceFor(centre.numberToken!));
    expect(rolled.players[0].resources.ore).toBe(2);
    expect(rolled.players[1].resources.ore).toBe(4);
  });
});

describe('vertex pips', () => {
  it('adds up visible tiles and reports the hidden ones apart', () => {
    const isle = newGame('obsidian_isle').board;
    const centre = isle.hexes.find((h) => h.isRich)!;
    expect(getVertexPips(isle, centre.vertexIds[0])).toEqual({ pips: 10, hiddenHexes: 0 });

    const fog = newGame('fog').board;
    const corner = fog.vertices.find((v) => v.adjacentHexIds.length === 1)!;
    expect(getVertexPips(fog, corner.id)).toEqual({ pips: 0, hiddenHexes: 1 });
    expect(getVertexPips(fog, 'nowhere')).toEqual({ pips: 0, hiddenHexes: 0 });
  });
});

describe('La Armadora', () => {
  const atPort = (state: GameState, ratio: 2 | 3) => {
    const port = state.board.ports.find((p) => p.ratio === ratio)!;
    return {
      port,
      state: {
        ...patchMe(state, { resources: RICH }),
        phase: 'MAIN_ACTION',
        buildings: { [port.vertexIds[0]]: { ownerId: 'p1', type: 'settlement' } },
      } as GameState,
    };
  };

  it('trades 2:1 once per turn from any dock, then at the usual rate', () => {
    const inland: GameState = { ...patchMe(newGame('balanced', 'shipowner'), { resources: RICH }), phase: 'MAIN_ACTION' };
    expect(getPlayerTradeRatio(inland, 'p1', 'wood')).toBe(4);

    const { state } = atPort(newGame('balanced', 'shipowner'), 3);
    expect(getPlayerTradeRatio(state, 'p1', 'wood')).toBe(2);
    const traded = tradeWithBank(state, 'wood', 'ore');
    expect(traded.players[0].resources.wood).toBe(7);
    expect(traded.players[0].stats.portTradesMade).toBe(1);
    expect(traded.lastCaptainAbility?.captainId).toBe('shipowner');
    expect(getPlayerTradeRatio(traded, 'p1', 'wood')).toBe(3);
    expect(getPlayerTradeRatio(endTurn(traded), 'p1', 'wood')).toBe(2);
  });

  it('keeps the ability when her own 2:1 dock already covers the resource', () => {
    const { port, state } = atPort(newGame('balanced', 'shipowner'), 2);
    const own = port.resource!;
    const other = own === 'wood' ? 'ore' : 'wood';
    const traded = tradeWithBank(state, own, other);
    expect(getPlayerTradeRatio(traded, 'p1', other)).toBe(2);
    const spent = tradeWithBank(traded, other, own);
    expect(getPlayerTradeRatio(spent, 'p1', other)).toBe(4);
    expect(getPlayerTradeRatio(spent, 'p1', own)).toBe(2);
  });
});

describe('El Astrónomo', () => {
  const withNewCard = (captainId: CaptainId): GameState => {
    const state = newGame('balanced', captainId);
    return {
      ...patchMe(state, {
        resources: createEmptyHand(),
        maneuverCards: [
          { id: 'a', type: 'year_of_plenty', boughtOnTurn: state.turnSequence, played: false },
          { id: 'b', type: 'monopoly', boughtOnTurn: state.turnSequence, played: false },
        ],
      }),
      phase: 'MAIN_ACTION',
    };
  };

  it('plays a card on the turn it was bought, still only one per turn', () => {
    const state = withNewCard('astronomer');
    expect(getPlayableManeuverCards(state)).toHaveLength(2);
    const played = playManeuverCard(state, 'a', { resources: ['ore', 'ore'] });
    expect(played.players[0].resources.ore).toBe(2);
    expect(played.lastCaptainAbility?.captainId).toBe('astronomer');
    expect(() => playManeuverCard(played, 'b', { resource: 'wood' })).toThrow();
  });

  it('does not change the rule for the other captains', () => {
    const state = withNewCard('merchant');
    expect(getPlayableManeuverCards(state)).toEqual([]);
    expect(() => playManeuverCard(state, 'a', { resources: ['ore', 'ore'] })).toThrow();
  });
});

describe('whole matches', () => {
  it('bots finish every scenario with all six captains', () => {
    for (const mode of MAP_MODES) {
      for (let seed = 1; seed <= 6; seed++) {
        const rng = seeded(seed);
        let state = createGameState(
          generateBoard(rng, mode),
          DEFAULT_PLAYER_PRESETS.map((p, i) => ({
            ...p,
            isBot: true,
            captainId: CAPTAIN_ORDER[(i + seed) % CAPTAIN_ORDER.length],
          })),
          10,
          rng,
        );
        for (let i = 0; i < 6000 && state.phase !== 'GAME_OVER'; i++) {
          const bot = getNextPendingBotDiscarder(state);
          state = bot ? respondBotDiscard(state, bot.id) : stepBot(state, rng);
        }
        expect(state.phase).toBe('GAME_OVER');
      }
    }
  });
});
