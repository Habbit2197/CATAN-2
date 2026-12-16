import { describe, expect, it } from 'vitest';
import {
  BOT_LEVELS,
  decideBotAction,
  decideBotTradeResponse,
  getNextPendingBotDiscarder,
  getNextPendingBotIsletChooser,
  respondBotDiscard,
  respondBotIsletChoice,
  respondBotToTradeOffer,
  stepBot,
} from './botPlayer.ts';
import {
  buildCity,
  buildRoad,
  computePlayerLongestRoad,
  counterPlayerTrade,
  createEmptyHand,
  createGameState,
  endTurn,
  getGameSummary,
  getLegalPirateHexIds,
  getLegalRobberHexIds,
  getLegalRoadEdges,
  getPirateStealVictims,
  getPublicSidePoints,
  getRobberStealVictims,
  getTeamStandings,
  getTotalResourceCards,
  isMatchWinner,
  moveRobber,
  playManeuverCard,
  proposePlayerTrade,
  acceptPlayerTrade,
  SEAT_PRESETS,
} from './gameEngine.ts';
import { getBoardSize, normalizeGameOptions } from './gameOptions.ts';
import { generateBoard } from './hexMath.ts';
import { areAllies, getAllianceTarget, isAllianceCrew } from './teams.ts';
import type {
  BotLevel,
  GameBoard,
  GameState,
  ManeuverCardType,
  PlayerConfig,
  PlayerState,
  ResourceHand,
  TeamId,
} from './types.ts';

function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Crew = 4 | 6;
const CREWS: readonly Crew[] = [4, 6];

/** p1, p3 (and p5) sail for Ámbar; p2, p4 (and p6) for Obsidiana. */
const crewOf = (size: Crew, patch: Partial<PlayerConfig> = {}): PlayerConfig[] =>
  SEAT_PRESETS.slice(0, size).map((p, i) => ({
    ...p,
    captainId: 'merchant',
    teamId: i % 2 === 0 ? 'amber' : 'obsidian',
    ...patch,
  }));

const hand = (cards: Partial<ResourceHand>): ResourceHand => ({ ...createEmptyHand(), ...cards });

/** p1 on turn, with an empty board. */
function inMainAction(size: Crew = 4, seed = 3, isArchipelago = false): GameState {
  return {
    ...createGameState(
      generateBoard(seeded(seed), 'balanced', getBoardSize(size), isArchipelago),
      crewOf(size),
      10,
      seeded(seed),
    ),
    phase: 'MAIN_ACTION',
    setupStep: null,
  };
}

const patchPlayers = (
  state: GameState,
  patches: Readonly<Record<string, Partial<PlayerState>>>,
): GameState => ({
  ...state,
  players: state.players.map((p) => ({ ...p, ...patches[p.id] })),
});

const withCard = (state: GameState, type: ManeuverCardType): GameState =>
  patchPlayers(state, {
    p1: { maneuverCards: [{ id: 'mc', type, boughtOnTurn: -1, played: false }] },
  });

const settle = (state: GameState, vertexId: string, ownerId: string): GameState => ({
  ...state,
  buildings: { ...state.buildings, [vertexId]: { ownerId, type: 'settlement' } },
});

/** A straight walk over the board: n edges and the n + 1 vertices they join. */
function findTrail(board: GameBoard, length: number) {
  const vertexIds = [board.hexes[0].vertexIds[0]];
  const edgeIds: string[] = [];
  const walk = (): boolean => {
    if (edgeIds.length === length) return true;
    const at = vertexIds.at(-1)!;
    for (const id of board.verticesById[at].adjacentEdgeIds) {
      const next = board.edgesById[id].vertexIds.find((v) => v !== at)!;
      if (vertexIds.includes(next)) continue;
      vertexIds.push(next);
      edgeIds.push(id);
      if (walk()) return true;
      vertexIds.pop();
      edgeIds.pop();
    }
    return false;
  };
  expect(walk()).toBe(true);
  return { vertexIds, edgeIds };
}

describe('Alianzas: teams and shared target', () => {
  it('fixes 16 points for 2v2 and 22 for 3v3, whatever target was asked for', () => {
    expect([3, 4, 5, 6].map(getAllianceTarget)).toEqual([null, 16, null, 22]);
    expect([3, 4, 5, 6].filter(isAllianceCrew)).toEqual([4, 6]);
    expect(inMainAction(4).victoryTarget).toBe(16);
    expect(inMainAction(6).victoryTarget).toBe(22);
  });

  it('alternates the turns of the teams, however the crew signed up', () => {
    const teams: TeamId[] = ['obsidian', 'obsidian', 'amber', 'obsidian', 'amber', 'amber'];
    const state = createGameState(
      generateBoard(seeded(1), 'balanced', 'large'),
      crewOf(6).map((p, i) => ({ ...p, teamId: teams[i] })),
    );
    expect(state.players.map((p) => p.id)).toEqual(['p1', 'p3', 'p2', 'p5', 'p4', 'p6']);
    expect(areAllies(state, 'p1', 'p4')).toBe(true);
    expect(areAllies(state, 'p1', 'p3')).toBe(false);
    expect(areAllies(state, 'p1', 'p1')).toBe(false);
  });

  it('refuses crews that do not split into two equal teams', () => {
    const board = generateBoard(seeded(1));
    expect(() => createGameState(board, crewOf(4).slice(0, 3))).toThrow(/4 o 6/);
    expect(() => createGameState(board, crewOf(6).slice(0, 5))).toThrow(/4 o 6/);
    expect(() => createGameState(board, crewOf(4, { teamId: 'amber' }))).toThrow(/mismo número/);
    const [first, ...rest] = crewOf(4);
    expect(() => createGameState(board, [{ ...first, teamId: undefined }, ...rest])).toThrow(/mismo número/);
  });

  it('wins with the sum of the team, hidden cards included, for 2v2 and 3v3', () => {
    for (const size of CREWS) {
      const base = inMainAction(size);
      const site = base.board.vertices[0].id;
      const mates = base.players.filter((p) => p.teamId === 'amber').map((p) => p.id);
      const target = getAllianceTarget(size)!;
      // One point short between public points and the hidden card of an ally
      const ready = patchPlayers(settle(base, site, 'p1'), {
        p1: { victoryPoints: 6, resources: hand({ wheat: 2, ore: 3 }) },
        p3: {
          victoryPoints: target - 8 - (size === 6 ? 5 : 0),
          maneuverCards: [{ id: 'vp', type: 'victory_point', boughtOnTurn: 0, played: false }],
        },
        ...(size === 6 ? { p5: { victoryPoints: 5 } } : {}),
        p2: { victoryPoints: 12 },
      });
      expect(getPublicSidePoints(ready, ready.players[0])).toBe(target - 2);

      const won = buildCity(ready, site);
      expect([won.phase, won.winnerId, won.winnerTeamId]).toEqual(['GAME_OVER', 'p1', 'amber']);
      expect(won.players.filter((p) => isMatchWinner(won, p.id)).map((p) => p.id)).toEqual(mates);
      expect(won.logs[0].message).toBe(`¡El Equipo Ámbar suma ${target} PV y gana la partida!`);
      expect(getTeamStandings(won).map((t) => [t.teamId, t.points])).toEqual([['amber', target], ['obsidian', 12]]);

      // Allies share the first place, ahead of the rival with the most points at the table
      const { ranking } = getGameSummary(won);
      expect(ranking.slice(0, mates.length).map((r) => r.place)).toEqual(mates.map(() => 1));
      expect(new Set(ranking.slice(mates.length).map((r) => r.place))).toEqual(new Set([mates.length + 1]));
    }
  });

  it('does not stop at 10 points of a single player, and waits for the turn of the team', () => {
    const base = inMainAction();
    const site = base.board.vertices[0].id;
    const rich = { resources: hand({ wheat: 2, ore: 3 }) };
    const alone = buildCity(patchPlayers(settle(base, site, 'p1'), { p1: { ...rich, victoryPoints: 12 } }), site);
    expect(alone.phase).toBe('MAIN_ACTION');
    expect(alone.winnerTeamId).toBeUndefined();

    // Obsidiana already has enough: it wins as soon as one of its own takes the helm
    const reached = patchPlayers(base, { p2: { victoryPoints: 7 }, p4: { victoryPoints: 9 } });
    const next = endTurn(reached);
    expect([next.phase, next.winnerId, next.winnerTeamId]).toEqual(['GAME_OVER', 'p2', 'obsidian']);
  });

  it('is an option that other matches do not notice', () => {
    expect(normalizeGameOptions({ alliances: true }).alliances).toBe(true);
    expect(normalizeGameOptions({ alliances: 'yes' })).not.toHaveProperty('alliances');
    expect(normalizeGameOptions({ alliances: false }, normalizeGameOptions({ alliances: true }))).not.toHaveProperty('alliances');
    const classic = createGameState(generateBoard(seeded(1)), SEAT_PRESETS.slice(0, 4), 12);
    expect(classic.victoryTarget).toBe(12);
    expect(classic.players[0]).not.toHaveProperty('teamId');
    expect(getTeamStandings(classic)).toEqual([]);
    expect(areAllies(classic, 'p1', 'p3')).toBe(false);
  });
});

describe('Alianzas: trade between allies', () => {
  const one = hand({ wood: 1 });
  const none = createEmptyHand();

  it('hands over a gift at once, for nothing, in 2v2 and 3v3', () => {
    for (const size of CREWS) {
      const base = patchPlayers(inMainAction(size), { p1: { resources: hand({ wood: 3, ore: 1 }) } });
      const given = proposePlayerTrade(base, 'p1', hand({ wood: 2, ore: 1 }), none, size === 6 ? 'p5' : 'p3');
      const receiver = given.players.find((p) => p.id === (size === 6 ? 'p5' : 'p3'))!;
      expect(given.activeTradeOffer).toBeNull();
      expect(given.players[0].resources).toEqual(one);
      expect(receiver.resources).toEqual(hand({ wood: 2, ore: 1 }));
      expect(given.lastGift).toMatchObject({ fromPlayerId: 'p1', toPlayerId: receiver.id });
      expect(given.logs[0].message).toBe(`Cedió 2 Teca + 1 Obsidiana a ${receiver.name}.`);
      expect(getGameSummary(given).tradesClosed).toBe(1);
    }
  });

  it('lets an ally be asked for cards, who may accept, refuse or answer with a gift', () => {
    const base = patchPlayers(inMainAction(), { p3: { resources: hand({ wood: 1, wheat: 2 }) } });
    const asked = proposePlayerTrade(base, 'p1', none, one, 'p3');
    expect(asked.activeTradeOffer?.toPlayerId).toBe('p3');
    const agreed = acceptPlayerTrade(asked, 'p3');
    expect(agreed.players.find((p) => p.id === 'p1')!.resources).toEqual(one);

    const answered = counterPlayerTrade(asked, 'p3', hand({ wheat: 2 }), none);
    expect(answered.activeTradeOffer).toBeNull();
    expect(answered.players.find((p) => p.id === 'p1')!.resources).toEqual(hand({ wheat: 2 }));
    expect(answered.lastGift).toMatchObject({ fromPlayerId: 'p3', toPlayerId: 'p1' });
  });

  it('keeps every other rule of trading', () => {
    const base = patchPlayers(inMainAction(), {
      p1: { resources: one },
      p2: { resources: hand({ ore: 1 }) },
    });
    // With a rival, or open to the table, something is always paid for something
    for (const target of ['p2', null]) {
      expect(() => proposePlayerTrade(base, 'p1', one, none, target)).toThrow(/pedir/);
      expect(() => proposePlayerTrade(base, 'p1', none, one, target)).toThrow(/ofrecer/);
    }
    expect(() => proposePlayerTrade(base, 'p1', none, none, 'p3')).toThrow(/ceder o pedir/);
    expect(() => proposePlayerTrade(base, 'p1', hand({ wood: 2 }), none, 'p3')).toThrow(/suficientes/);
    expect(() => proposePlayerTrade(base, 'p1', hand({ wood: 1, ore: -1 }), none, 'p3')).toThrow();
    expect(() => proposePlayerTrade(base, 'p1', hand({ wood: 2, ore: -1 }), none, 'p3')).toThrow(/inválida/);
    expect(() => proposePlayerTrade(base, 'p1', one, none, 'p1')).toThrow(/destinatario/);
    expect(() => proposePlayerTrade(base, 'p3', none, one, 'p1')).toThrow(/turno/);
    expect(() => proposePlayerTrade({ ...base, phase: 'ROLL_DICE' }, 'p1', one, none, 'p3')).toThrow();
    const toRival = proposePlayerTrade(base, 'p1', one, hand({ ore: 1 }), 'p2');
    expect(() => counterPlayerTrade(toRival, 'p2', hand({ ore: 1 }), none)).toThrow(/pedir/);
  });
});

describe('Alianzas: ports of an ally', () => {
  it('do not cut the trade route, unlike those of a rival', () => {
    for (const size of CREWS) {
      const base = inMainAction(size);
      const { vertexIds, edgeIds } = findTrail(base.board, 6);
      const roads = Object.fromEntries(edgeIds.slice(0, 5).map((id) => [id, 'p1']));
      const ready = patchPlayers({ ...base, roads }, { p1: { resources: hand({ wood: 1, brick: 1 }) } });

      const allied = buildRoad(settle(ready, vertexIds[3], 'p3'), edgeIds[5]);
      expect([allied.longestRoadOwnerId, allied.longestRoadLength]).toEqual(['p1', 6]);
      const cut = buildRoad(settle(ready, vertexIds[3], 'p2'), edgeIds[5]);
      expect(cut.longestRoadOwnerId).toBeNull();

      const port = settle(ready, vertexIds[3], 'p3').buildings;
      expect(computePlayerLongestRoad(base.board, roads, port, 'p1')).toBe(3);
      expect(computePlayerLongestRoad(base.board, roads, port, 'p1', {}, ['p3'])).toBe(5);
    }
  });

  it('let a road go on past them, but do not start one', () => {
    const base = patchPlayers(inMainAction(), { p1: { resources: hand({ wood: 1, brick: 1 }) } });
    const { vertexIds, edgeIds } = findTrail(base.board, 2);
    const road = { ...base, roads: { [edgeIds[0]]: 'p1' } };
    expect(getLegalRoadEdges(settle(road, vertexIds[1], 'p3'))).toContain(edgeIds[1]);
    expect(getLegalRoadEdges(settle(road, vertexIds[1], 'p2'))).not.toContain(edgeIds[1]);
    expect(getLegalRoadEdges(settle(base, vertexIds[1], 'p3'))).toEqual([]);
  });
});

describe('Alianzas: nobody robs an ally', () => {
  it('with the corsair on land or at sea', () => {
    const cards = { resources: hand({ ore: 2 }) };
    const base = patchPlayers(inMainAction(4, 3, true), { p2: cards, p3: cards, p4: cards });
    const land = base.board.hexes.find((h) => !h.isSea && h.id !== base.board.robberHexId)!;
    let state: GameState = { ...settle(base, land.vertexIds[0], 'p3'), phase: 'MOVE_ROBBER' };
    expect(getRobberStealVictims(state, land.id)).toEqual([]);
    expect(moveRobber(state, land.id).lastSteal ?? null).toBeNull();
    state = settle(state, land.vertexIds[2], 'p2');
    expect(getRobberStealVictims(state, land.id)).toEqual(['p2']);
    expect(() => moveRobber(patchPlayers(state, { p1: { captainId: 'lookout' } }), land.id, 'p3', undefined, 'ore')).toThrow();

    const water = base.board.hexes.find((h) => h.isSea && h.id !== base.board.pirateHexId)!;
    const ships = { [water.edgeIds[0]]: 'p3', [water.edgeIds[2]]: 'p4' };
    expect(getPirateStealVictims({ ...state, ships }, water.id)).toEqual(['p4']);
  });

  it('with Monopolio', () => {
    const base = patchPlayers(withCard(inMainAction(), 'monopoly'), {
      p2: { resources: hand({ ore: 2 }) },
      p3: { resources: hand({ ore: 3 }) },
      p4: { resources: hand({ ore: 1 }) },
    });
    const played = playManeuverCard(base, 'mc', { resource: 'ore' });
    expect(played.players.map((p) => p.resources.ore)).toEqual([3, 0, 3, 0]);
  });
});

describe('Alianzas: cooperative bots', () => {
  const asBot = (state: GameState, botLevel: BotLevel) =>
    patchPlayers(state, { p1: { isBot: true, botLevel } });

  it('never send the corsair against an ally while there is another place', () => {
    for (const size of CREWS) {
      for (const level of BOT_LEVELS) {
        for (let seed = 1; seed <= 25; seed++) {
          const rng = seeded(seed);
          const base = asBot(inMainAction(size, seed, seed % 2 === 0), level);
          const land = base.board.hexes.filter((h) => !h.isSea && h.id !== base.board.robberHexId);
          const sea = base.board.hexes.filter((h) => h.isSea && h.id !== base.board.pirateHexId);
          // The ally leads, with a full hand, and every rival is an easier prey to overlook
          let state: GameState = {
            ...patchPlayers(base, { p3: { victoryPoints: 9, resources: hand({ ore: 6 }) } }),
            phase: 'MOVE_ROBBER',
          };
          const allyTiles = land.filter(() => rng() < 0.6);
          for (const hex of allyTiles) state = settle(state, hex.vertexIds[0], 'p3');
          const ships = Object.fromEntries(
            sea.filter(() => rng() < 0.6).map((hex) => [hex.edgeIds[0], 'p3']),
          );
          if (sea.length > 0) state = { ...state, ships };

          const isOnAlly = (hexId: string) =>
            state.board.hexesById[hexId].vertexIds.some((v) => state.buildings[v]?.ownerId === 'p3');
          const isByAllyShip = (hexId: string) =>
            state.board.hexesById[hexId].edgeIds.some((e) => state.ships?.[e] === 'p3');
          const action = decideBotAction(state, rng)!;
          if (action.type === 'move_pirate') {
            expect(getLegalPirateHexIds(state).some((id) => !isByAllyShip(id))).toBe(true);
            expect(isByAllyShip(action.hexId)).toBe(false);
          } else {
            expect(action.type).toBe('move_robber');
            const hasWayOut = getLegalRobberHexIds(state).some((id) => !isOnAlly(id));
            if (action.type === 'move_robber' && hasWayOut) expect(isOnAlly(action.hexId)).toBe(false);
          }
        }
      }
    }
  });

  it('still move when every tile belongs to an ally, without robbing them', () => {
    const base = asBot(inMainAction(), 'navigator');
    let state: GameState = { ...base, phase: 'MOVE_ROBBER' };
    for (const hex of base.board.hexes) state = settle(state, hex.vertexIds[0], 'p3');
    state = patchPlayers(state, { p3: { resources: hand({ ore: 5 }) } });
    const next = stepBot(state, seeded(1));
    expect(next.phase).toBe('MAIN_ACTION');
    expect(next.players.find((p) => p.id === 'p3')!.resources.ore).toBe(5);
  });

  it('free the tile of an ally with a Vigía', () => {
    const base = withCard(asBot(inMainAction(), 'navigator'), 'knight');
    const robbed = base.board.hexesById[base.board.robberHexId].vertexIds[0];
    const state: GameState = { ...base, phase: 'ROLL_DICE' };
    expect(decideBotAction(settle(state, robbed, 'p3'), seeded(1))?.type).toBe('play_maneuver');
    expect(decideBotAction(settle(state, robbed, 'p2'), seeded(1))?.type).toBe('roll_dice');
  });

  it('give an ally what they ask for, unless it costs them a build, and never a rival', () => {
    const base = patchPlayers(inMainAction(), {
      p2: { isBot: true, resources: hand({ sheep: 2 }) },
      p3: { isBot: true, resources: hand({ sheep: 2 }) },
    });
    const asked = proposePlayerTrade(base, 'p1', createEmptyHand(), hand({ sheep: 2 }), 'p3');
    const helped = respondBotToTradeOffer(asked, 'p3');
    expect(helped.players[0].resources).toEqual(hand({ sheep: 2 }));

    // p3 has no port yet, so its goal is the port that these cards pay for
    const aboutToBuild = patchPlayers(asked, {
      p3: { resources: hand({ wood: 1, brick: 1, sheep: 2, wheat: 1 }) },
    });
    expect(decideBotTradeResponse(aboutToBuild, 'p3').type).toBe('reject');
    const broke = patchPlayers(asked, { p3: { resources: createEmptyHand() } });
    expect(decideBotTradeResponse(broke, 'p3').type).toBe('reject');

    const rival = proposePlayerTrade(
      patchPlayers(base, { p1: { resources: hand({ ore: 1 }) } }),
      'p1',
      hand({ ore: 1 }),
      hand({ sheep: 2 }),
      'p2',
    );
    expect(decideBotTradeResponse(rival, 'p2').type).not.toBe('accept');
  });

  it('finish 2v2 and 3v3 matches, on any map, without a single robbery between allies', () => {
    const wins = { amber: 0, obsidian: 0 };
    for (const size of CREWS) {
      for (let seed = 1; seed <= 24; seed++) {
        const rng = seeded(size * 1000 + seed);
        let state = createGameState(
          generateBoard(rng, seed % 4 === 1 ? 'fog' : 'balanced', getBoardSize(size), seed % 2 === 0),
          crewOf(size).map((p, i) => ({ ...p, isBot: true, botLevel: BOT_LEVELS[(i + seed) % 3] })),
          10,
          rng,
        );
        for (let i = 0; i < 20_000 && state.phase !== 'GAME_OVER'; i++) {
          const before = state;
          const discarder = getNextPendingBotDiscarder(state);
          const chooser = getNextPendingBotIsletChooser(state);
          state = discarder
            ? respondBotDiscard(state, discarder.id)
            : chooser
              ? respondBotIsletChoice(state, chooser.id)
              : stepBot(state, rng);
          expect(state).not.toBe(before);
          const steal = state.lastSteal;
          if (steal) expect(areAllies(state, steal.thiefId, steal.victimId)).toBe(false);
        }
        expect(state.phase).toBe('GAME_OVER');
        const winners = getTeamStandings(state).find((t) => t.teamId === state.winnerTeamId)!;
        expect(winners.points).toBeGreaterThanOrEqual(size === 4 ? 16 : 22);
        expect(state.players.every((p) => getTotalResourceCards(p.resources) >= 0)).toBe(true);
        wins[winners.teamId]++;
      }
    }
    // Alternating turns gives neither team the match beforehand
    expect(Math.min(wins.amber, wins.obsidian)).toBeGreaterThan(8);
  });
});
