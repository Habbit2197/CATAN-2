import { describe, expect, it } from 'vitest';
import {
  createEmptyHand,
  getLegalSetupRoadEdges,
  getLegalSetupSettlementVertices,
  getTotalResourceCards,
  TRADE_ACTION_TYPES,
} from '../../app/src/core/gameEngine.ts';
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

    const state = manager.startGame(room.code, 'p1').stateBySocketId.get('sock-2');
    expect(state?.victoryTarget).toBe(12);
    expect(state?.board.mapMode).toBe('random');
    expect(() => manager.updateRoomOptions(room.code, 'p1', { victoryTarget: 8 })).toThrow();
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
