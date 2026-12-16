import { describe, expect, it } from 'vitest';
import {
  createEmptyHand,
  getLegalSetupRoadEdges,
  getLegalSetupSettlementVertices,
  getTotalResourceCards,
  TRADE_ACTION_TYPES,
} from '../../app/src/core/gameEngine.ts';
import type { GameState, ResourceHand } from '../../app/src/core/types.ts';
import { REACTION_COOLDOWN_MS, REACTIONS } from '../../app/src/core/reactions.ts';
import { RoomManager } from './roomManager.ts';

function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

describe('authoritative RoomManager', () => {
  it('creates 4-letter rooms, supports captain selection, validates turns & player trade responses, filters private state, and supports token reconnection', () => {
    const manager = new RoomManager(createSeededRng(88));

    const hostSession = manager.createRoom('sock-1', 'Elena', 3, 'merchant');
    expect(hostSession.room.code).toMatch(/^[A-Z]{4}$/);
    expect(hostSession.playerId).toBe('p1');

    const p2Session = manager.joinRoom('sock-2', hostSession.room.code, 'Mateo');
    const p3Session = manager.joinRoom('sock-3', hostSession.room.code, 'Sofía');
    const updatedSnap = manager.selectCaptain(hostSession.room.code, 'p2', 'lookout');
    expect(updatedSnap.players.find((p) => p.id === 'p2')?.captainId).toBe('lookout');

    expect(() =>
      manager.joinRoom('sock-4', hostSession.room.code, 'Lucas'),
    ).toThrow();
    expect(() =>
      manager.startGame(hostSession.room.code, p2Session.playerId),
    ).toThrow();

    manager.setReady(hostSession.room.code, 'p2', true);
    manager.setReady(hostSession.room.code, 'p3', true);
    const started = manager.startGame(hostSession.room.code, hostSession.playerId);
    let p1State = started.stateBySocketId.get('sock-1');
    expect(p1State?.players[0].captainId).toBe('merchant');
    expect(p1State?.players[1].captainId).toBe('lookout');
    if (!p1State) return;

    // Out-of-turn action rejected strictly
    const legalV = getLegalSetupSettlementVertices(p1State);
    expect(() =>
      manager.handlePlayerAction(hostSession.room.code, 'p2', {
        type: 'place_setup_settlement',
        vertexId: legalV[0],
      }),
    ).toThrow();

    // Complete setup via socket actions
    for (let step = 0; step < 6; step++) {
      const snap = manager.getRoomSnapshot(hostSession.room.code);
      expect(snap).not.toBeNull();
      const activeIdx = p1State.activePlayerIndex;
      const activeId = p1State.players[activeIdx].id;
      const vId = getLegalSetupSettlementVertices(p1State)[0];
      const s1 = manager.handlePlayerAction(hostSession.room.code, activeId, {
        type: 'place_setup_settlement',
        vertexId: vId,
      });
      const activeAfterS = s1.stateBySocketId.get(`sock-${activeIdx + 1}`)!;
      const eId = getLegalSetupRoadEdges(activeAfterS)[0];
      const s2 = manager.handlePlayerAction(hostSession.room.code, activeId, {
        type: 'place_setup_road',
        edgeId: eId,
      });
      p1State = s2.stateBySocketId.get('sock-1')!;
    }
    expect(p1State.phase).toBe('ROLL_DICE');

    // Roll non-7 (rng(88) rolls until MAIN_ACTION)
    while (p1State.phase === 'ROLL_DICE' || p1State.phase === 'MOVE_ROBBER') {
      if (p1State.phase === 'ROLL_DICE') {
        p1State = manager
          .handlePlayerAction(hostSession.room.code, 'p1', { type: 'roll_dice' })
          .stateBySocketId.get('sock-1')!;
      } else {
        const currentRobber = p1State.board.robberHexId;
        const targetHex = p1State.board.hexes.find((h) => h.id !== currentRobber);
        if (!targetHex) break;
        const targetHexId: string = targetHex.id;
        p1State = manager
          .handlePlayerAction(hostSession.room.code, 'p1', {
            type: 'move_robber',
            hexId: targetHexId,
          })
          .stateBySocketId.get('sock-1')!;
      }
    }

    // Reconnection test + trade response by non-active rival
    const disconnectedSnap = manager.disconnectSocket('sock-2');
    expect(disconnectedSnap?.players.find((p) => p.id === 'p2')?.connected).toBe(false);

    const reconnected = manager.joinRoom(
      'sock-2-new',
      hostSession.room.code,
      'Mateo',
      p2Session.sessionToken,
    );
    expect(reconnected.reconnected).toBe(true);
    expect(reconnected.gameState).not.toBeNull();
    if (reconnected.gameState) {
      expect(getTotalResourceCards(reconnected.gameState.players[0].resources)).toBe(0);
    }

    // Find a resource p1 holds to test PROPOSE + REJECT by p3
    const p1Res = (['wood', 'brick', 'sheep', 'wheat', 'ore'] as const).find(
      (r) => p1State.players[0].resources[r] > 0,
    );
    if (p1Res) {
      const reqRes = p1Res === 'wood' ? 'ore' : 'wood';
      const proposed = manager.handlePlayerAction(hostSession.room.code, 'p1', {
        type: TRADE_ACTION_TYPES.PROPOSE,
        toPlayerId: 'p3',
        offering: { ...createEmptyHand(), [p1Res]: 1 },
        requesting: { ...createEmptyHand(), [reqRes]: 1 },
      });
      expect(proposed.stateBySocketId.get('sock-3')?.activeTradeOffer?.toPlayerId).toBe('p3');

      const rejected = manager.handlePlayerAction(hostSession.room.code, p3Session.playerId, {
        type: TRADE_ACTION_TYPES.REJECT,
      });
      expect(rejected.stateBySocketId.get('sock-1')?.activeTradeOffer).toBeNull();
    }
  });

  it('lets only the host set match options before the start and applies them to the game', () => {
    const manager = new RoomManager(createSeededRng(5));
    const { room } = manager.createRoom('sock-1', 'Elena', 3, undefined, {
      victoryTarget: 8,
      mapMode: 'random',
    });
    expect(room.options).toEqual({ victoryTarget: 8, mapMode: 'random' });
    manager.joinRoom('sock-2', room.code, 'Mateo');
    manager.joinRoom('sock-3', room.code, 'Sofía');

    expect(() => manager.updateRoomOptions(room.code, 'p2', { victoryTarget: 12 })).toThrow();
    const updated = manager.updateRoomOptions(room.code, 'p1', { victoryTarget: 12 });
    expect(updated.options).toEqual({ victoryTarget: 12, mapMode: 'random' });

    // Unknown values from the wire never reach the game
    const invalid = { victoryTarget: 1, mapMode: 'cheat' } as never;
    expect(manager.updateRoomOptions(room.code, 'p1', invalid).options).toEqual(updated.options);

    manager.setReady(room.code, 'p2', true);
    manager.setReady(room.code, 'p3', true);
    const state = manager.startGame(room.code, 'p1').stateBySocketId.get('sock-2');
    expect(state?.victoryTarget).toBe(12);
    expect(state?.board.mapMode).toBe('random');
    expect(() => manager.updateRoomOptions(room.code, 'p1', { victoryTarget: 8 })).toThrow();
  });

  it('plays the fog scenario without telling anyone what it hides', () => {
    const manager = new RoomManager(createSeededRng(8));
    const { room } = manager.createRoom('sock-1', 'Elena', 3, 'shipowner', { mapMode: 'fog' });
    expect(room.options.mapMode).toBe('fog');
    expect(room.players[0].captainId).toBe('shipowner');
    manager.joinRoom('sock-2', room.code, 'Mateo');
    expect(manager.selectCaptain(room.code, 'p2', 'astronomer').players[1].captainId).toBe('astronomer');
    manager.setReady(room.code, 'p2', true);

    const started = manager.startGame(room.code, 'p1').stateBySocketId;
    const board = started.get('sock-1')!.board;
    const isMasked = (hex: (typeof board.hexes)[number]) =>
      hex.terrain === 'desert' && hex.numberToken === null;
    for (const state of started.values()) {
      const hidden = state.board.hexes.filter((h) => h.isHidden);
      expect(hidden).toHaveLength(12);
      expect(hidden.every(isMasked)).toBe(true);
      expect(hidden.every((h) => isMasked(state.board.hexesById[h.id]))).toBe(true);
    }

    const corner = board.vertices.find((v) => v.adjacentHexIds.length === 1)!;
    const update = manager.handlePlayerAction(room.code, 'p1', {
      type: 'place_setup_settlement',
      vertexId: corner.id,
    });
    for (const state of update.stateBySocketId.values()) {
      const found = state.board.hexesById[corner.adjacentHexIds[0]];
      expect(found.isHidden).toBeUndefined();
      expect(isMasked(found)).toBe(false);
      expect(state.board.hexes.filter((h) => h.isHidden)).toHaveLength(11);
      expect(state.lastDiscovery?.playerId).toBe('p1');
      expect(state.players[0].publicResourceCount).toBe(1);
    }
  });

  it('starts the obsidian isle and keeps the default captains for bots', () => {
    const manager = new RoomManager(createSeededRng(9));
    const { room } = manager.createRoom('sock-1', 'Elena', 4, 'astronomer', { mapMode: 'obsidian_isle' });
    for (let i = 0; i < 3; i++) manager.addBot(room.code, 'p1', 'navigator');
    expect(manager.getRoomSnapshot(room.code)?.players.map((p) => p.captainId)).toEqual([
      'astronomer',
      'cartographer',
      'merchant',
      'forger',
    ]);
    const state = manager.startGame(room.code, 'p1').stateBySocketId.get('sock-1');
    expect(state?.board.hexes.filter((h) => h.isRich)).toHaveLength(1);
  });

  it('relays quick reactions from any seat without touching the game', () => {
    let now = 1_000;
    const manager = new RoomManager(createSeededRng(11), () => now);
    const { room } = manager.createRoom('sock-1', 'Elena', 3);
    manager.joinRoom('sock-2', room.code, 'Mateo');
    expect(() => manager.sendReaction(room.code, 'p1', 'good_deal')).toThrow(/no ha comenzado/);
    manager.setReady(room.code, 'p2', true);
    manager.startGame(room.code, 'p1');
    // It is p1's turn, but p2 may talk
    const before = JSON.stringify(manager.getRoomSnapshot(room.code));
    for (const { id } of REACTIONS) {
      expect(manager.sendReaction(room.code, 'p2', id)).toEqual({ playerId: 'p2', reactionId: id });
      now += REACTION_COOLDOWN_MS;
    }
    expect(JSON.stringify(manager.getRoomSnapshot(room.code))).toBe(before);
  });

  it('rejects unknown reactions, strangers and floods', () => {
    let now = 1_000;
    const manager = new RoomManager(createSeededRng(12), () => now);
    const { room } = manager.createRoom('sock-1', 'Elena', 3);
    manager.addBot(room.code, 'p1', 'navigator');
    manager.startGame(room.code, 'p1');

    for (const invalid of ['<b>hola</b>', '', undefined, null, 'toString']) {
      expect(() => manager.sendReaction(room.code, 'p1', invalid as never)).toThrow(/no válida/);
    }
    expect(() => manager.sendReaction(room.code, 'p4', 'good_deal')).toThrow();
    expect(() => manager.sendReaction('ZZZZ', 'p1', 'good_deal')).toThrow();

    manager.sendReaction(room.code, 'p1', 'good_deal');
    now += REACTION_COOLDOWN_MS - 1;
    expect(() => manager.sendReaction(room.code, 'p1', 'well_played')).toThrow(/Espera/);
    now += 1;
    expect(manager.sendReaction(room.code, 'p1', 'well_played').reactionId).toBe('well_played');
  });

  it('keeps defaults for clients that do not send options', () => {
    const manager = new RoomManager(createSeededRng(6));
    const { room } = manager.createRoom('sock-1', 'Elena', 3);
    expect(room.options).toEqual({ victoryTarget: 10, mapMode: 'balanced' });
  });

  it('tracks ready state, reuses freed seats and hands the host role over', () => {
    const manager = new RoomManager(createSeededRng(7));
    const { room } = manager.createRoom('sock-1', 'Elena', 4);
    manager.joinRoom('sock-2', room.code, 'Mateo');
    manager.joinRoom('sock-3', room.code, 'Sofía');
    const readyOf = (snap: { players: readonly { id: string; ready: boolean }[] }) =>
      snap.players.map((p) => `${p.id}:${p.ready}`);

    expect(readyOf(manager.setReady(room.code, 'p2', true))).toEqual(['p1:true', 'p2:true', 'p3:false']);
    // Changing the rules asks everybody to confirm again
    expect(readyOf(manager.updateRoomOptions(room.code, 'p1', { victoryTarget: 8 }))).toEqual([
      'p1:true',
      'p2:false',
      'p3:false',
    ]);

    manager.leaveRoom('sock-2');
    const rejoined = manager.joinRoom('sock-4', room.code, 'Lucas');
    expect(rejoined.playerId).toBe('p2');
    expect(new Set(rejoined.room.players.map((p) => p.color)).size).toBe(3);

    const afterHostLeft = manager.leaveRoom('sock-1');
    expect(afterHostLeft?.hostPlayerId).toBe('p3');
    expect(() => manager.startGame(room.code, 'p3')).toThrow();
  });
});

/** A manager with a clock the test moves by hand. */
function createTimedManager(seed: number) {
  let time = 1_000;
  const manager = new RoomManager(createSeededRng(seed), () => time);
  return {
    manager,
    advance: (ms: number) => {
      time += ms;
    },
    /** Jumps to the next bot move or timeout and plays it. */
    runNext: (code: string) => {
      const delay = manager.getAutomationDelay(code);
      if (delay === null) return null;
      time += delay;
      return manager.runAutomation(code);
    },
  };
}

/** Lets the clock and the bots play until the host can act in MAIN_ACTION. */
function runUntilHostMainAction(
  runNext: (code: string) => { readonly stateBySocketId: ReadonlyMap<string, GameState> } | null,
  code: string,
): GameState {
  for (let i = 0; i < 400; i++) {
    const state = runNext(code)?.stateBySocketId.get('sock-1');
    if (state?.phase === 'MAIN_ACTION' && state.activePlayerIndex === 0) return state;
  }
  throw new Error('The host never reached MAIN_ACTION');
}

const hand = (patch: Partial<ResourceHand>): ResourceHand => ({ ...createEmptyHand(), ...patch });

describe('lobby crew', () => {
  it('lets only the host add and remove bots, up to the room size', () => {
    const { manager } = createTimedManager(11);
    const { room } = manager.createRoom('sock-1', 'Elena', 4);
    manager.joinRoom('sock-2', room.code, 'Mateo');

    expect(() => manager.addBot(room.code, 'p2', 'navigator')).toThrow();
    expect(() => manager.addBot(room.code, 'p1', 'genius' as never)).toThrow();

    manager.addBot(room.code, 'p1', 'apprentice');
    const full = manager.addBot(room.code, 'p1', 'strategist');
    expect(full.players.map((p) => p.botLevel ?? null)).toEqual([
      null,
      null,
      'apprentice',
      'strategist',
    ]);
    expect(full.players.filter((p) => p.isBot).every((p) => p.ready && p.connected)).toBe(true);
    expect(new Set(full.players.map((p) => p.color)).size).toBe(4);
    expect(() => manager.addBot(room.code, 'p1', 'navigator')).toThrow();
    expect(() => manager.joinRoom('sock-3', room.code, 'Lucas')).toThrow();

    // Guests cannot remove anybody, and the host cannot remove a connected person
    expect(() => manager.removeSeat(room.code, 'p2', 'p3')).toThrow();
    expect(() => manager.removeSeat(room.code, 'p1', 'p2')).toThrow();
    expect(() => manager.removeSeat(room.code, 'p1', 'p1')).toThrow();
    manager.removeSeat(room.code, 'p1', 'p3');
    expect(manager.joinRoom('sock-3', room.code, 'Lucas').playerId).toBe('p3');
  });

  it('never leaves a bot as host nor keeps a room with only bots', () => {
    const { manager } = createTimedManager(12);
    const { room } = manager.createRoom('sock-1', 'Elena', 4);
    manager.addBot(room.code, 'p1', 'navigator');
    manager.joinRoom('sock-2', room.code, 'Mateo');
    expect(manager.leaveRoom('sock-1')?.hostPlayerId).toBe('p3');
    expect(manager.leaveRoom('sock-2')).toBeNull();
    expect(manager.getRoomSnapshot(room.code)).toBeNull();
  });

  it('starts with 2 participants once every guest is ready', () => {
    const { manager } = createTimedManager(13);
    const { room } = manager.createRoom('sock-1', 'Elena', 4);
    expect(() => manager.startGame(room.code, 'p1')).toThrow('2 participantes');

    manager.joinRoom('sock-2', room.code, 'Mateo');
    expect(() => manager.startGame(room.code, 'p1')).toThrow('listos');
    manager.setReady(room.code, 'p2', true);
    manager.setReady(room.code, 'p2', false);
    expect(() => manager.startGame(room.code, 'p1')).toThrow('listos');
    manager.setReady(room.code, 'p2', true);

    // A guest who lost the connection is not ready, but the host can free the seat
    manager.disconnectSocket('sock-2');
    expect(() => manager.startGame(room.code, 'p1')).toThrow('listos');
    manager.removeSeat(room.code, 'p1', 'p2');

    manager.addBot(room.code, 'p1', 'strategist');
    const state = manager.startGame(room.code, 'p1').stateBySocketId.get('sock-1');
    expect(state?.players.map((p) => p.isBot)).toEqual([false, true]);
    expect(state?.players[1].botLevel).toBe('strategist');
    expect(() => manager.addBot(room.code, 'p1', 'navigator')).toThrow();
  });
});

describe('server-driven turns', () => {
  it('plays bot turns one paced step at a time and hands the turn back', () => {
    const { manager, advance } = createTimedManager(21);
    const { room } = manager.createRoom('sock-1', 'Elena', 3);
    manager.addBot(room.code, 'p1', 'navigator');
    manager.addBot(room.code, 'p1', 'apprentice');
    let state = manager.startGame(room.code, 'p1').stateBySocketId.get('sock-1')!;
    // It is the host's turn and there is no limit: nothing to automate
    expect(manager.getAutomationDelay(room.code)).toBeNull();

    state = manager.handlePlayerAction(room.code, 'p1', {
      type: 'place_setup_settlement',
      vertexId: getLegalSetupSettlementVertices(state)[0],
    }).stateBySocketId.get('sock-1')!;
    state = manager.handlePlayerAction(room.code, 'p1', {
      type: 'place_setup_road',
      edgeId: getLegalSetupRoadEdges(state)[0],
    }).stateBySocketId.get('sock-1')!;

    const delay = manager.getAutomationDelay(room.code)!;
    expect(delay).toBeGreaterThanOrEqual(500);
    expect(manager.runAutomation(room.code)).toBeNull();

    // Two bots place twice each (settlement + road) before the host's second placement
    let steps = 0;
    while (manager.getAutomationDelay(room.code) !== null) {
      advance(manager.getAutomationDelay(room.code)!);
      state = manager.runAutomation(room.code)!.stateBySocketId.get('sock-1')!;
      steps += 1;
    }
    expect(steps).toBe(8);
    expect(state.phase).toBe('SETUP_ROUND_2');
    expect(state.activePlayerIndex).toBe(0);
  });

  it('pauses while nobody is connected and resumes on reconnection', () => {
    const { manager, advance } = createTimedManager(22);
    const host = manager.createRoom('sock-1', 'Elena', 3, undefined, { turnLimitSeconds: 60 });
    const { code } = host.room;
    manager.addBot(code, 'p1', 'navigator');
    manager.startGame(code, 'p1');
    expect(manager.getAutomationDelay(code)).toBe(60_000);

    manager.disconnectSocket('sock-1');
    advance(300_000);
    expect(manager.getAutomationDelay(code)).toBeNull();
    expect(manager.runAutomation(code)).toBeNull();

    manager.joinRoom('sock-9', code, 'Elena', host.sessionToken);
    expect(manager.getAutomationDelay(code)).toBe(60_000);
  });

  it('rolls for whoever lets the time run out and then passes the turn', () => {
    const { manager, advance, runNext } = createTimedManager(23);
    const { room } = manager.createRoom('sock-1', 'Elena', 3, undefined, { turnLimitSeconds: 90 });
    const { code } = room;
    expect(room.options.turnLimitSeconds).toBe(90);
    expect(manager.updateRoomOptions(code, 'p1', { turnLimitSeconds: 60 }).options.turnLimitSeconds).toBe(60);
    manager.joinRoom('sock-2', code, 'Mateo');
    manager.setReady(code, 'p2', true);
    expect(manager.startGame(code, 'p1').snapshot.turnRemainingMs).toBe(60_000);

    // Nobody touches the board: the clock alone completes the opening
    let state: GameState | undefined;
    for (let i = 0; i < 8; i++) state = runNext(code)?.stateBySocketId.get('sock-1');
    expect(state?.phase).toBe('ROLL_DICE');
    expect(manager.getAutomationDelay(code)).toBe(60_000);

    advance(59_999);
    expect(manager.runAutomation(code)).toBeNull();
    const rolled = runNext(code)!;
    expect(rolled.stateBySocketId.get('sock-1')?.lastRoll).not.toBeNull();
    expect(rolled.stateBySocketId.get('sock-1')?.phase).not.toBe('ROLL_DICE');
    expect(rolled.snapshot.turnRemainingMs).toBe(15_000);

    for (let i = 0; i < 5; i++) {
      state = runNext(code)?.stateBySocketId.get('sock-1');
      if (state?.activePlayerIndex === 1) break;
    }
    expect(state?.activePlayerIndex).toBe(1);
    expect(state?.phase).toBe('ROLL_DICE');
    expect(manager.getRoomSnapshot(code)?.turnRemainingMs).toBe(60_000);
  });

  it('does not refill the clock when the player acts, and can be switched off', () => {
    const { manager, advance } = createTimedManager(24);
    const { room } = manager.createRoom('sock-1', 'Elena', 3, undefined, { turnLimitSeconds: 60 });
    manager.addBot(room.code, 'p1', 'navigator');
    const state = manager.startGame(room.code, 'p1').stateBySocketId.get('sock-1')!;
    advance(20_000);
    const update = manager.handlePlayerAction(room.code, 'p1', {
      type: 'place_setup_settlement',
      vertexId: getLegalSetupSettlementVertices(state)[0],
    });
    expect(update.snapshot.turnRemainingMs).toBe(40_000);

    const other = manager.createRoom('sock-2', 'Mateo', 3, undefined, { turnLimitSeconds: 60 });
    const off = manager.updateRoomOptions(other.room.code, 'p1', { turnLimitSeconds: 0 });
    expect(off.options.turnLimitSeconds).toBeUndefined();
  });

  it('plays whole matches with bots and an absent person without getting stuck', () => {
    for (const seed of [31, 32, 33, 34, 35]) {
      const { manager, runNext } = createTimedManager(seed);
      const { room } = manager.createRoom('sock-1', 'Elena', 4, undefined, {
        turnLimitSeconds: 60,
        victoryTarget: 8,
      });
      manager.addBot(room.code, 'p1', 'apprentice');
      manager.addBot(room.code, 'p1', 'navigator');
      manager.addBot(room.code, 'p1', 'strategist');
      manager.startGame(room.code, 'p1');
      let phase = '';
      for (let i = 0; i < 6000 && phase !== 'GAME_OVER'; i++) {
        const update = runNext(room.code);
        expect(update).not.toBeNull();
        phase = update!.stateBySocketId.get('sock-1')!.phase;
      }
      expect(phase).toBe('GAME_OVER');
      expect(manager.getAutomationDelay(room.code)).toBeNull();
    }
  });
});

describe('online trading', () => {
  /** Host with two people aboard, in MAIN_ACTION, plus a hand that the table can trade. */
  function setUpTrade(seed: number) {
    const timed = createTimedManager(seed);
    const { manager, runNext } = timed;
    const { code } = manager.createRoom('sock-1', 'Elena', 3, undefined, { turnLimitSeconds: 60 }).room;
    manager.joinRoom('sock-2', code, 'Mateo');
    manager.joinRoom('sock-3', code, 'Sofía');
    manager.setReady(code, 'p2', true);
    manager.setReady(code, 'p3', true);
    manager.startGame(code, 'p1');
    const resources = ['wood', 'brick', 'sheep', 'wheat', 'ore'] as const;
    for (let i = 0; i < 400; i++) {
      const update = runNext(code)!;
      const [host, p2, p3] = ['sock-1', 'sock-2', 'sock-3'].map(
        (id, idx) => update.stateBySocketId.get(id)!.players[idx].resources,
      );
      const state = update.stateBySocketId.get('sock-1')!;
      if (state.phase !== 'MAIN_ACTION' || state.activePlayerIndex !== 0) continue;
      const ask = resources.find((r) => p2[r] > 0 && p3[r] > 0);
      const give = resources.find((r) => r !== ask && host[r] > 0);
      if (ask && give) return { manager, code, ask, give, host, p3 };
    }
    throw new Error('No tradeable hand found');
  }

  it('lets the active player close an open offer with whoever accepted', () => {
    const { manager, code, ask, give, host, p3 } = setUpTrade(41);
    const offered = manager.handlePlayerAction(code, 'p1', {
      type: TRADE_ACTION_TYPES.PROPOSE,
      toPlayerId: null,
      offering: hand({ [give]: 1 }),
      requesting: hand({ [ask]: 1 }),
    });
    const offerId = offered.stateBySocketId.get('sock-2')!.activeTradeOffer!.id;

    expect(() =>
      manager.handlePlayerAction(code, 'p1', { type: TRADE_ACTION_TYPES.CONFIRM, withPlayerId: 'p3' }),
    ).toThrow();
    expect(() =>
      manager.handlePlayerAction(code, 'p2', { type: TRADE_ACTION_TYPES.ACCEPT, offerId: 'tr:old' }),
    ).toThrow('ya no está disponible');

    manager.handlePlayerAction(code, 'p2', { type: TRADE_ACTION_TYPES.ACCEPT, offerId });
    const both = manager.handlePlayerAction(code, 'p3', { type: TRADE_ACTION_TYPES.ACCEPT, offerId });
    const seen = both.stateBySocketId.get('sock-1')!;
    expect(seen.activeTradeOffer?.acceptedByPlayerIds).toEqual(['p2', 'p3']);
    expect(seen.players[0].resources).toEqual(host);

    // Somebody can still change their mind, and only the proposer closes the deal
    const changed = manager.handlePlayerAction(code, 'p2', { type: TRADE_ACTION_TYPES.REJECT, offerId });
    expect(changed.stateBySocketId.get('sock-1')?.activeTradeOffer?.acceptedByPlayerIds).toEqual(['p3']);
    expect(() =>
      manager.handlePlayerAction(code, 'p3', { type: TRADE_ACTION_TYPES.CONFIRM, withPlayerId: 'p3' }),
    ).toThrow();

    const closed = manager.handlePlayerAction(code, 'p1', {
      type: TRADE_ACTION_TYPES.CONFIRM,
      withPlayerId: 'p3',
      offerId,
    });
    expect(closed.stateBySocketId.get('sock-1')?.activeTradeOffer).toBeNull();
    expect(closed.stateBySocketId.get('sock-1')?.players[0].resources[ask]).toBe(host[ask] + 1);
    expect(closed.stateBySocketId.get('sock-3')?.players[2].resources[give]).toBe(p3[give] + 1);
  });

  it('closes a targeted offer as soon as its only recipient accepts', () => {
    const { manager, code, ask, give, host } = setUpTrade(42);
    manager.handlePlayerAction(code, 'p1', {
      type: TRADE_ACTION_TYPES.PROPOSE,
      toPlayerId: 'p2',
      offering: hand({ [give]: 1 }),
      requesting: hand({ [ask]: 1 }),
    });
    const closed = manager.handlePlayerAction(code, 'p2', { type: TRADE_ACTION_TYPES.ACCEPT });
    expect(closed.stateBySocketId.get('sock-1')?.activeTradeOffer).toBeNull();
    expect(closed.stateBySocketId.get('sock-1')?.players[0].resources[give]).toBe(host[give] - 1);
  });

  it('rejects hands with negative amounts', () => {
    const { manager, code, ask, give } = setUpTrade(43);
    expect(() =>
      manager.handlePlayerAction(code, 'p1', {
        type: TRADE_ACTION_TYPES.PROPOSE,
        toPlayerId: null,
        offering: { ...hand({ [give]: 2 }), [ask]: -1 },
        requesting: hand({ [ask]: 1 }),
      }),
    ).toThrow('inválida');
  });

  it('gets an answer from every bot without taking the turn away', () => {
    const { manager, runNext } = createTimedManager(44);
    const { code } = manager.createRoom('sock-1', 'Elena', 4, undefined, { turnLimitSeconds: 60 }).room;
    manager.addBot(code, 'p1', 'navigator');
    manager.addBot(code, 'p1', 'strategist');
    manager.startGame(code, 'p1');
    let state = runUntilHostMainAction(runNext, code);
    while (Object.values(state.players[0].resources).every((n) => n === 0)) {
      state = runUntilHostMainAction(runNext, code);
    }
    const give = (['wood', 'brick', 'sheep', 'wheat', 'ore'] as const).find(
      (r) => state.players[0].resources[r] > 0,
    )!;
    manager.handlePlayerAction(code, 'p1', {
      type: TRADE_ACTION_TYPES.PROPOSE,
      toPlayerId: null,
      offering: hand({ [give]: 1 }),
      requesting: hand({ [give === 'ore' ? 'wood' : 'ore']: 1 }),
    });
    const first = runNext(code)!.stateBySocketId.get('sock-1')!;
    const second = runNext(code)!.stateBySocketId.get('sock-1')!;
    for (const next of [first, second]) {
      expect(next.activePlayerIndex).toBe(0);
      expect(next.phase).toBe('MAIN_ACTION');
    }
    const offer = second.activeTradeOffer;
    if (offer && !offer.isCounter) {
      expect((offer.acceptedByPlayerIds?.length ?? 0) + offer.rejectedByPlayerIds.length).toBe(2);
    }
  });
});

describe('Gran Flota rooms', () => {
  const CARD = { sheep: 1, wheat: 1, ore: 1 };

  /** Six people on board, with the opening placements done by the overdue clock. */
  function startSixPeople(seed: number) {
    const timed = createTimedManager(seed);
    const { manager, runNext } = timed;
    const { code } = manager.createRoom('sock-1', 'Elena', 6, undefined, { turnLimitSeconds: 60 }).room;
    for (let seat = 2; seat <= 6; seat++) {
      manager.joinRoom(`sock-${seat}`, code, `Navegante ${seat}`);
      manager.setReady(code, `p${seat}`, true);
    }
    let state = manager.startGame(code, 'p1').stateBySocketId.get('sock-1')!;
    return {
      ...timed,
      code,
      /** Lets the clock run until `isReached`, as seen by the host. */
      runUntil: (isReached: (state: GameState) => boolean) => {
        for (let i = 0; i < 600 && !isReached(state); i++) {
          state = runNext(code)!.stateBySocketId.get('sock-1')!;
        }
        expect(isReached(state)).toBe(true);
        return state;
      },
    };
  }

  it('seats six people or bots, each with a colour, and refuses the seventh', () => {
    const { manager } = createTimedManager(51);
    const { room } = manager.createRoom('sock-1', 'Elena', 6);
    expect(room.maxPlayers).toBe(6);
    expect(room.options.grandFleet).toBe(true);
    // The big map cannot be switched off in a room for six
    expect(manager.updateRoomOptions(room.code, 'p1', { grandFleet: false }).options.grandFleet).toBe(true);

    for (let seat = 2; seat <= 4; seat++) manager.joinRoom(`sock-${seat}`, room.code, '');
    manager.addBot(room.code, 'p1', 'navigator');
    const full = manager.addBot(room.code, 'p1', 'strategist');
    expect(full.players.map((p) => p.id)).toEqual(['p1', 'p2', 'p3', 'p4', 'p5', 'p6']);
    expect(new Set(full.players.map((p) => p.color)).size).toBe(6);
    expect(() => manager.joinRoom('sock-7', room.code, 'Siete')).toThrow('completa');
    expect(() => manager.addBot(room.code, 'p1', 'navigator')).toThrow('completa');

    for (let seat = 2; seat <= 4; seat++) manager.setReady(room.code, `p${seat}`, true);
    const state = manager.startGame(room.code, 'p1').stateBySocketId.get('sock-1')!;
    expect(state.players).toHaveLength(6);
    expect(state.board.hexes).toHaveLength(30);
  });

  it('keeps classic rooms on 19 hexes unless the host chooses the expansion', () => {
    const { manager } = createTimedManager(52);
    const hexCount = (maxPlayers: 4, options: { readonly grandFleet?: boolean }, socket: string) => {
      const { code } = manager.createRoom(socket, 'Elena', maxPlayers, undefined, options).room;
      for (let i = 0; i < 3; i++) manager.addBot(code, 'p1', 'navigator');
      expect(() => manager.addBot(code, 'p1', 'navigator')).toThrow('completa');
      return manager.startGame(code, 'p1').stateBySocketId.get(socket)!.board.hexes.length;
    };
    expect(hexCount(4, {}, 'sock-a')).toBe(19);
    expect(hexCount(4, { grandFleet: true }, 'sock-b')).toBe(30);
    expect(manager.createRoom('sock-c', 'Elena', 40 as never).room.maxPlayers).toBe(4);
  });

  it('gives each rival a short clock to build after every turn', () => {
    const { manager, code, runUntil, runNext, advance } = startSixPeople(53);
    const state = runUntil((s) => s.phase === 'SPECIAL_BUILD');
    const builder = state.players[state.activePlayerIndex];
    expect(builder.id).not.toBe(state.specialBuild?.turnOwnerId);
    expect(manager.getRoomSnapshot(code)!.turnRemainingMs).toBe(20_000);
    expect(state.specialBuild?.waitingPlayerIds).toEqual([]);

    // Only the builder may act, and never trade
    const other = state.players.find((p) => p.id !== builder.id)!;
    expect(() => manager.handlePlayerAction(code, other.id, { type: 'end_turn' })).toThrow('No es tu turno');
    expect(() =>
      manager.handlePlayerAction(code, builder.id, { type: 'redeem_tide', receiveResource: 'ore' }),
    ).toThrow();

    // Time runs out: the next rival builds, or the next turn begins
    advance(19_000);
    expect(manager.runAutomation(code)).toBeNull();
    const after = runNext(code)!.stateBySocketId.get('sock-1')!;
    expect(`${after.phase}:${after.activePlayerIndex}`).not.toBe(`SPECIAL_BUILD:${state.activePlayerIndex}`);
  });

  it('lets a rival buy a card and pass, without refilling the clock', () => {
    const { manager, code, runUntil, advance } = startSixPeople(54);
    const canBuy = (s: GameState) => {
      if (s.phase !== 'SPECIAL_BUILD') return false;
      const id = s.players[s.activePlayerIndex].id;
      const own = manager.joinRoom(`sock-${id.slice(1)}`, code, '', tokens.get(id)).gameState!;
      const hand = own.players[own.activePlayerIndex].resources;
      return Object.entries(CARD).every(([res, n]) => hand[res as keyof ResourceHand] >= n);
    };
    const tokens = new Map<string, string>();
    // Session tokens are private: read them from the room the manager keeps
    const rooms = (manager as unknown as {
      rooms: Map<string, { players: { id: string; sessionToken: string }[] }>;
    }).rooms;
    for (const p of rooms.get(code)!.players) tokens.set(p.id, p.sessionToken);

    const state = runUntil(canBuy);
    const { id } = state.players[state.activePlayerIndex];
    advance(5_000);
    const bought = manager.handlePlayerAction(code, id, { type: 'buy_maneuver' });
    expect(bought.snapshot.turnRemainingMs).toBe(15_000);
    const seen = bought.stateBySocketId.get(`sock-${id.slice(1)}`)!;
    expect(seen.phase).toBe('SPECIAL_BUILD');
    expect(seen.players[seen.activePlayerIndex].maneuverCards).toHaveLength(1);

    const passed = manager.handlePlayerAction(code, id, { type: 'end_turn' }).stateBySocketId.get('sock-1')!;
    expect(passed.players[passed.activePlayerIndex].id).not.toBe(id);
  });

  it('plays a whole match of one idle person and five bots', () => {
    const { manager, runNext } = createTimedManager(55);
    const { code } = manager.createRoom('sock-1', 'Elena', 6, undefined, {
      victoryTarget: 8,
      turnLimitSeconds: 60,
    }).room;
    for (let i = 0; i < 5; i++) manager.addBot(code, 'p1', 'strategist');
    let state = manager.startGame(code, 'p1').stateBySocketId.get('sock-1')!;
    const builders = new Set<string>();
    for (let i = 0; i < 12_000 && state.phase !== 'GAME_OVER'; i++) {
      state = runNext(code)!.stateBySocketId.get('sock-1')!;
      if (state.phase === 'SPECIAL_BUILD') builders.add(state.players[state.activePlayerIndex].id);
    }
    expect(state.phase).toBe('GAME_OVER');
    expect(builders.size).toBe(6);
    expect(manager.getAutomationDelay(code)).toBeNull();
  });
});
