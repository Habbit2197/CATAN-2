import { describe, expect, it } from 'vitest';
import {
  getNextPendingBotDiscarder,
  getNextPendingBotIsletChooser,
  respondBotDiscard,
  respondBotIsletChoice,
  stepBot,
} from './botPlayer.ts';
import {
  CAMPAIGN_CHAPTERS,
  completeChapter,
  countCompletedChapters,
  createCampaignGame,
  getChapterNumber,
  getCurrentChapter,
  getNextChapter,
  isCampaignComplete,
  isChapterOpen,
  parseCampaignProgress,
  settleStalledChapter,
} from './campaign.ts';
import type { CampaignChapterId, CampaignProgress } from './campaign.ts';
import { endTurn } from './gameEngine.ts';
import { getBoardSizeOf } from './hexMath.ts';
import { getTideStatus, TIDE_TURNS } from './obsidianRules.ts';
import type { GameState } from './types.ts';

function createRng(seed: number): () => number {
  let value = seed;
  return () => {
    value = (value * 1664525 + 1013904223) % 4294967296;
    return value / 4294967296;
  };
}

const ids = CAMPAIGN_CHAPTERS.map(({ id }) => id);
const game = (id: CampaignChapterId) => createCampaignGame(id, 'merchant', createRng(11));
const inMainPhase = (state: GameState): GameState => ({ ...state, phase: 'MAIN_ACTION', setupStep: null });

describe('campaign progress', () => {
  it('opens the chapters one by one and unlocks the reward with the last', () => {
    let progress: CampaignProgress = {};
    ids.forEach((id, index) => {
      expect(ids.filter((other) => isChapterOpen(progress, other))).toEqual(ids.slice(0, index + 1));
      expect(getCurrentChapter(progress).id).toBe(id);
      expect(isCampaignComplete(progress)).toBe(false);
      progress = completeChapter(progress, id, 100 + index);
      expect(countCompletedChapters(progress)).toBe(index + 1);
    });
    expect(isCampaignComplete(progress)).toBe(true);
    expect(getCurrentChapter(progress).id).toBe('throne');
  });

  it('does not skip chapters, and winning again keeps the first date', () => {
    expect(completeChapter({}, 'mist', 5)).toEqual({});
    const won = completeChapter({}, 'landing', 5);
    expect(completeChapter(won, 'landing', 9)).toBe(won);
    expect(won).toEqual({ landing: 5 });
  });

  it('knows which chapter follows', () => {
    expect(ids.map(getChapterNumber)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(getNextChapter('landing')?.id).toBe('tides');
    expect(getNextChapter('throne')).toBeNull();
  });

  it('trusts only what it understands of a stored progress', () => {
    expect(parseCampaignProgress(null)).toEqual({});
    expect(parseCampaignProgress('landing')).toEqual({});
    expect(parseCampaignProgress({ landing: 7, tides: 'yes', strait: Infinity, kraken: 1 })).toEqual({ landing: 7 });
  });
});

describe('campaign chapters', () => {
  it('seats the player first, against as many captains as the chapter asks for', () => {
    expect(CAMPAIGN_CHAPTERS.map(({ id }) => game(id).players.length)).toEqual([2, 3, 3, 4, 4, 6]);
    expect(CAMPAIGN_CHAPTERS.map(({ id }) => game(id).victoryTarget)).toEqual([7, 8, 10, 10, 12, 14]);
    for (const id of ids) {
      const { players, ruleset } = game(id);
      expect(ruleset).toBe('obsidian');
      expect(players.map((p) => p.isBot)).toEqual(players.map((_, seat) => seat > 0));
      expect(players[0].captainId).toBe('merchant');
      expect(new Set(players.map((p) => p.captainId)).size).toBe(players.length);
    }
  });

  it('lays out the map of each chapter', () => {
    expect(game('strait').board.isArchipelago).toBe(true);
    expect(game('mist').board.hexes.some((hex) => hex.isHidden)).toBe(true);
    expect(game('volcano').board.hexes.filter((hex) => hex.isRich)).toHaveLength(2);
    expect(getBoardSizeOf(game('throne').board)).toBe('large');
  });

  it('sails «El Desembarco» without tides and turns them every 3 turns in «Mareas Vivas»', () => {
    const calm = inMainPhase(game('landing'));
    for (let turnSequence = 1; turnSequence < 30; turnSequence++) {
      expect(getTideStatus({ ...calm, turnSequence })).toBeNull();
    }
    let state = inMainPhase(game('tides'));
    const tides: string[] = [];
    for (let turn = 1; turn <= 12; turn++) {
      const tide = getTideStatus(state)!;
      tides.push(`${tide.current}:${tide.turnsLeft}`);
      state = { ...endTurn(state), phase: 'MAIN_ACTION' };
    }
    expect(tides).toEqual(
      ['calm', 'trade_winds', 'volcanic_fever', 'blockade'].flatMap((tide) => [3, 2, 1].map((left) => `${tide}:${left}`)),
    );
    expect(state.logs.filter((log) => log.message.startsWith('Cambia la marea'))).toHaveLength(4);
    expect(getTideStatus(game('strait'))?.turnsLeft).toBe(TIDE_TURNS);
  });
});

describe('a chapter without room left', () => {
  const full = (patch: Partial<GameState> = {}): GameState => ({
    ...game('throne'),
    phase: 'ROLL_DICE',
    maneuverDeck: [],
    // Nobody has anything on the board to grow from
    buildings: {},
    roads: {},
    ...patch,
  });
  const withPoints = (state: GameState, points: readonly number[]): GameState => ({
    ...state,
    players: state.players.map((p, i) => ({ ...p, victoryPoints: points[i] })),
  });

  it('goes to whoever has most points, and to the player in a tie', () => {
    const lost = settleStalledChapter(withPoints(full(), [12, 11, 13, 9, 9, 9]));
    expect([lost.phase, lost.winnerId]).toEqual(['GAME_OVER', 'p3']);
    const tied = settleStalledChapter(withPoints(full(), [13, 11, 13, 9, 9, 9]));
    expect(tied.winnerId).toBe('p1');
    expect(tied.logs[0].message).toContain('gana la partida con 13 PV');
  });

  it('counts hidden points and turns them up', () => {
    const state = withPoints(full(), [12, 13, 9, 9, 9, 9]);
    const card = { id: 'c1', type: 'victory_point', boughtOnTurn: 1, played: false } as const;
    const settled = settleStalledChapter({
      ...state,
      players: state.players.map((p, i) => (i === 0 ? { ...p, maneuverCards: [card, { ...card, id: 'c2' }] } : p)),
    });
    expect(settled.winnerId).toBe('p1');
    expect(settled.players[0].victoryPoints).toBe(14);
  });

  it('carries on while someone can still score', () => {
    const base = full();
    const vertex = base.board.vertices[0];
    const building = { ownerId: 'p2', type: 'settlement' } as const;
    const route = base.board.edges.find((edge) => edge.vertexIds.includes(vertex.id))!;
    const open: GameState[] = [
      full({ maneuverDeck: game('throne').maneuverDeck }),
      full({ phase: 'MAIN_ACTION' }),
      full({ buildings: { [vertex.id]: building } }),
      full({ roads: { [route.id]: 'p4' } }),
    ];
    for (const state of open) expect(settleStalledChapter(state)).toBe(state);
  });

  it('always lets the last chapter end', () => {
    for (const seed of [3, 4, 5, 6]) {
      const rng = createRng(seed);
      let state = createCampaignGame('throne', 'merchant', rng);
      state = {
        ...state,
        players: state.players.map((p) => ({ ...p, isBot: true, botLevel: p.botLevel ?? 'navigator' })),
      };
      for (let i = 0; i < 6000 && state.phase !== 'GAME_OVER'; i++) {
        const discarder = getNextPendingBotDiscarder(state);
        const chooser = getNextPendingBotIsletChooser(state);
        state = settleStalledChapter(
          discarder
            ? respondBotDiscard(state, discarder.id)
            : chooser
              ? respondBotIsletChoice(state, chooser.id)
              : stepBot(state, rng),
        );
      }
      expect(state.phase).toBe('GAME_OVER');
    }
  });
});
