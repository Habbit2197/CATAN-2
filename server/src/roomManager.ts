import { randomUUID } from 'node:crypto';
import { CAPTAIN_ORDER, CAPTAINS } from '../../app/src/core/captains.ts';
import type { CaptainId } from '../../app/src/core/captains.ts';
import {
  acceptPlayerTrade,
  buildCity,
  buildRoad,
  buildSettlement,
  buyManeuverCard,
  counterPlayerTrade,
  createGameState,
  DEFAULT_PLAYER_PRESETS,
  discardResources,
  endTurn,
  filterStateForPlayer,
  getActivePlayer,
  moveRobber,
  placeSetupRoad,
  placeSetupSettlement,
  playManeuverCard,
  proposePlayerTrade,
  redeemTideTokens,
  rejectPlayerTrade,
  rollDice,
  stealFromVictim,
  TRADE_ACTION_TYPES,
  tradeWithBank,
} from '../../app/src/core/gameEngine.ts';
import {
  DEFAULT_GAME_OPTIONS,
  normalizeGameOptions,
} from '../../app/src/core/gameOptions.ts';
import type { GameOptions } from '../../app/src/core/gameOptions.ts';
import { generateBoard } from '../../app/src/core/hexMath.ts';
import type { GameState, PlayerConfig } from '../../app/src/core/types.ts';
import type {
  ClientGameAction,
  RoomPlayerInfo,
  RoomSnapshot,
  SessionJoinPayload,
} from './protocol.ts';

interface InternalRoomPlayer {
  readonly id: string;
  name: string;
  readonly color: string;
  captainId: CaptainId;
  readonly sessionToken: string;
  socketId: string | null;
  connected: boolean;
  ready: boolean;
}

interface InternalRoom {
  readonly code: string;
  hostPlayerId: string;
  readonly maxPlayers: 3 | 4;
  readonly players: InternalRoomPlayer[];
  options: GameOptions;
  gameState: GameState | null;
}

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

export class RoomManager {
  private readonly rooms = new Map<string, InternalRoom>();
  private readonly socketToPlayer = new Map<
    string,
    { readonly roomCode: string; readonly playerId: string }
  >();
  private readonly rng: () => number;

  constructor(rng: () => number = Math.random) {
    this.rng = rng;
  }

  private generateUniqueRoomCode(): string {
    for (let attempt = 0; attempt < 200; attempt++) {
      let code = '';
      for (let i = 0; i < 4; i++) {
        const idx = Math.floor(this.rng() * ROOM_CODE_ALPHABET.length);
        code += ROOM_CODE_ALPHABET[idx];
      }
      if (!this.rooms.has(code)) {
        return code;
      }
    }
    throw new Error('No fue posible generar un código de sala disponible.');
  }

  private toSnapshot(room: InternalRoom): RoomSnapshot {
    const players: RoomPlayerInfo[] = room.players.map((p) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      captainId: p.captainId,
      connected: p.connected,
      isHost: p.id === room.hostPlayerId,
      ready: p.id === room.hostPlayerId || (p.ready && p.connected),
    }));
    return {
      code: room.code,
      hostPlayerId: room.hostPlayerId,
      maxPlayers: room.maxPlayers,
      started: room.gameState !== null,
      options: room.options,
      players,
    };
  }

  public getRoomSnapshot(roomCode: string): RoomSnapshot | null {
    const room = this.rooms.get(roomCode.toUpperCase());
    return room ? this.toSnapshot(room) : null;
  }

  public getSocketBinding(
    socketId: string,
  ): { readonly roomCode: string; readonly playerId: string } | null {
    return this.socketToPlayer.get(socketId) ?? null;
  }

  public createRoom(
    socketId: string,
    playerName: string,
    maxPlayers: 3 | 4 = 4,
    captainId: CaptainId = CAPTAIN_ORDER[0],
    options: Partial<GameOptions> = DEFAULT_GAME_OPTIONS,
  ): SessionJoinPayload {
    const code = this.generateUniqueRoomCode();
    const hostPreset = DEFAULT_PLAYER_PRESETS[0];
    const hostPlayer: InternalRoomPlayer = {
      id: 'p1',
      name: playerName.trim() || hostPreset.name,
      color: hostPreset.color,
      captainId: CAPTAINS[captainId] ? captainId : CAPTAIN_ORDER[0],
      sessionToken: randomUUID(),
      socketId,
      connected: true,
      ready: false,
    };

    const room: InternalRoom = {
      code,
      hostPlayerId: hostPlayer.id,
      maxPlayers,
      players: [hostPlayer],
      options: normalizeGameOptions(options),
      gameState: null,
    };

    this.rooms.set(code, room);
    this.socketToPlayer.set(socketId, {
      roomCode: code,
      playerId: hostPlayer.id,
    });

    return {
      room: this.toSnapshot(room),
      playerId: hostPlayer.id,
      sessionToken: hostPlayer.sessionToken,
      reconnected: false,
      gameState: null,
    };
  }

  public joinRoom(
    socketId: string,
    rawCode: string,
    playerName: string,
    sessionToken?: string,
  ): SessionJoinPayload {
    const code = rawCode.trim().toUpperCase();
    const room = this.rooms.get(code);
    if (!room) {
      throw new Error(`No existe ninguna sala con el código ${code}.`);
    }

    // Reconnection path via sessionToken (even if game already started)
    if (sessionToken) {
      const existing = room.players.find((p) => p.sessionToken === sessionToken);
      if (existing) {
        if (existing.socketId && existing.socketId !== socketId) {
          this.socketToPlayer.delete(existing.socketId);
        }
        existing.socketId = socketId;
        existing.connected = true;
        this.socketToPlayer.set(socketId, {
          roomCode: room.code,
          playerId: existing.id,
        });

        return {
          room: this.toSnapshot(room),
          playerId: existing.id,
          sessionToken: existing.sessionToken,
          reconnected: true,
          gameState: room.gameState
            ? filterStateForPlayer(room.gameState, existing.id)
            : null,
        };
      }
    }

    if (room.gameState !== null) {
      throw new Error('La partida ya comenzó. Necesitas tu token de sesión para reconectarte.');
    }

    if (room.players.length >= room.maxPlayers) {
      throw new Error('La sala ya está completa.');
    }

    // First free seat: someone may have left the lobby before this player arrived.
    const nextIndex = DEFAULT_PLAYER_PRESETS.findIndex(
      (_, index) => !room.players.some((p) => p.id === `p${index + 1}`),
    );
    const preset = DEFAULT_PLAYER_PRESETS[nextIndex];
    const newPlayer: InternalRoomPlayer = {
      id: `p${nextIndex + 1}`,
      name: playerName.trim() || preset.name,
      color: preset.color,
      captainId: CAPTAIN_ORDER[nextIndex % CAPTAIN_ORDER.length],
      sessionToken: randomUUID(),
      socketId,
      connected: true,
      ready: false,
    };

    room.players.push(newPlayer);
    this.socketToPlayer.set(socketId, {
      roomCode: room.code,
      playerId: newPlayer.id,
    });

    return {
      room: this.toSnapshot(room),
      playerId: newPlayer.id,
      sessionToken: newPlayer.sessionToken,
      reconnected: false,
      gameState: null,
    };
  }

  public selectCaptain(
    roomCode: string,
    playerId: string,
    captainId: CaptainId,
  ): RoomSnapshot {
    const room = this.rooms.get(roomCode.toUpperCase());
    if (!room) {
      throw new Error('Sala no encontrada.');
    }
    if (room.gameState !== null) {
      throw new Error('No puedes cambiar de Capitán con la partida iniciada.');
    }
    if (!CAPTAINS[captainId]) {
      throw new Error('Capitán no válido.');
    }
    const player = room.players.find((p) => p.id === playerId);
    if (!player) {
      throw new Error('Jugador no encontrado en la sala.');
    }
    player.captainId = captainId;
    return this.toSnapshot(room);
  }

  /** Host-only lobby settings; omitted or unknown values keep the current choice. */
  public updateRoomOptions(
    roomCode: string,
    requesterPlayerId: string,
    options: Partial<GameOptions>,
  ): RoomSnapshot {
    const room = this.rooms.get(roomCode.toUpperCase());
    if (!room) {
      throw new Error('Sala no encontrada.');
    }
    if (room.hostPlayerId !== requesterPlayerId) {
      throw new Error('Solo el anfitrión puede cambiar las opciones de la partida.');
    }
    if (room.gameState !== null) {
      throw new Error('No puedes cambiar las opciones con la partida iniciada.');
    }
    room.options = normalizeGameOptions(options, room.options);
    // The rules changed, so everyone has to confirm again.
    for (const player of room.players) {
      player.ready = false;
    }
    return this.toSnapshot(room);
  }

  public setReady(roomCode: string, playerId: string, ready: boolean): RoomSnapshot {
    const room = this.rooms.get(roomCode.toUpperCase());
    if (!room) {
      throw new Error('Sala no encontrada.');
    }
    if (room.gameState !== null) {
      throw new Error('La partida ya ha comenzado.');
    }
    const player = room.players.find((p) => p.id === playerId);
    if (!player) {
      throw new Error('Jugador no encontrado en la sala.');
    }
    player.ready = ready === true;
    return this.toSnapshot(room);
  }

  public startGame(
    roomCode: string,
    requesterPlayerId: string,
  ): {
    readonly snapshot: RoomSnapshot;
    readonly stateBySocketId: ReadonlyMap<string, GameState>;
  } {
    const room = this.rooms.get(roomCode.toUpperCase());
    if (!room) {
      throw new Error('Sala no encontrada.');
    }
    if (room.hostPlayerId !== requesterPlayerId) {
      throw new Error('Solo el anfitrión puede iniciar la partida.');
    }
    if (room.gameState !== null) {
      throw new Error('La partida ya ha comenzado.');
    }
    if (room.players.length < 3 || room.players.length > 4) {
      throw new Error('Se necesitan 3 o 4 jugadores conectados para empezar.');
    }

    const configs: PlayerConfig[] = room.players.map((p) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      isBot: false,
      captainId: p.captainId,
    }));

    const board = generateBoard(this.rng, room.options.mapMode);
    room.gameState = createGameState(
      board,
      configs,
      room.options.victoryTarget,
      this.rng,
    );

    return {
      snapshot: this.toSnapshot(room),
      stateBySocketId: this.buildFilteredStates(room),
    };
  }

  public handlePlayerAction(
    roomCode: string,
    playerId: string,
    action: ClientGameAction,
  ): {
    readonly snapshot: RoomSnapshot;
    readonly stateBySocketId: ReadonlyMap<string, GameState>;
  } {
    const room = this.rooms.get(roomCode.toUpperCase());
    if (!room) {
      throw new Error('Sala no encontrada.');
    }
    if (!room.gameState) {
      throw new Error('La partida aún no ha comenzado.');
    }
    if (room.gameState.phase === 'GAME_OVER') {
      throw new Error('La partida ya ha terminado.');
    }

    const isTradeResponse =
      action.type === TRADE_ACTION_TYPES.ACCEPT ||
      action.type === TRADE_ACTION_TYPES.REJECT ||
      action.type === TRADE_ACTION_TYPES.COUNTER;

    // Any player owing cards after a 7 may discard out of turn.
    const isDiscard = action.type === 'discard_resources';

    const active = getActivePlayer(room.gameState);
    if (!isTradeResponse && !isDiscard && active.id !== playerId) {
      throw new Error(`No es tu turno (turno de ${active.name}).`);
    }

    let nextState: GameState;
    switch (action.type) {
      case 'place_setup_settlement':
        nextState = placeSetupSettlement(room.gameState, action.vertexId);
        break;
      case 'place_setup_road':
        nextState = placeSetupRoad(room.gameState, action.edgeId);
        break;
      case 'roll_dice':
        nextState = rollDice(room.gameState, this.rng);
        break;
      case 'move_robber':
        nextState = moveRobber(
          room.gameState,
          action.hexId,
          action.victimId,
          this.rng,
          action.chosenResource,
        );
        break;
      case 'steal_from_victim':
        nextState = stealFromVictim(
          room.gameState,
          action.victimId,
          this.rng,
          action.chosenResource,
        );
        break;
      case 'build_road':
        nextState = buildRoad(
          room.gameState,
          action.edgeId,
          action.waivedResource,
        );
        break;
      case 'build_settlement':
        nextState = buildSettlement(room.gameState, action.vertexId);
        break;
      case 'build_city':
        nextState = buildCity(room.gameState, action.vertexId);
        break;
      case 'buy_maneuver':
        nextState = buyManeuverCard(room.gameState);
        break;
      case 'play_maneuver':
        nextState = playManeuverCard(room.gameState, action.cardId, {
          resources: action.resources,
          resource: action.resource,
        });
        break;
      case 'trade_bank':
        nextState = tradeWithBank(
          room.gameState,
          action.giveResource,
          action.receiveResource,
        );
        break;
      case 'redeem_tide':
        nextState = redeemTideTokens(room.gameState, action.receiveResource);
        break;
      case TRADE_ACTION_TYPES.PROPOSE:
        nextState = proposePlayerTrade(
          room.gameState,
          playerId,
          action.offering,
          action.requesting,
          action.toPlayerId,
        );
        break;
      case TRADE_ACTION_TYPES.ACCEPT:
        nextState = acceptPlayerTrade(room.gameState, playerId);
        break;
      case TRADE_ACTION_TYPES.REJECT:
        nextState = rejectPlayerTrade(room.gameState, playerId);
        break;
      case TRADE_ACTION_TYPES.COUNTER:
        nextState = counterPlayerTrade(
          room.gameState,
          playerId,
          action.offering,
          action.requesting,
        );
        break;
      case 'discard_resources':
        nextState = discardResources(room.gameState, playerId, action.discard);
        break;
      case 'end_turn':
        nextState = endTurn(room.gameState);
        break;
      default:
        throw new Error('Acción de juego no reconocida.');
    }

    room.gameState = nextState;

    return {
      snapshot: this.toSnapshot(room),
      stateBySocketId: this.buildFilteredStates(room),
    };
  }

  public disconnectSocket(socketId: string): RoomSnapshot | null {
    const binding = this.socketToPlayer.get(socketId);
    if (!binding) {
      return null;
    }
    this.socketToPlayer.delete(socketId);

    const room = this.rooms.get(binding.roomCode);
    if (!room) {
      return null;
    }
    const player = room.players.find((p) => p.id === binding.playerId);
    if (player && player.socketId === socketId) {
      player.socketId = null;
      player.connected = false;
    }
    return this.toSnapshot(room);
  }

  public leaveRoom(socketId: string): RoomSnapshot | null {
    const binding = this.socketToPlayer.get(socketId);
    if (!binding) {
      return null;
    }
    this.socketToPlayer.delete(socketId);

    const room = this.rooms.get(binding.roomCode);
    if (!room) {
      return null;
    }

    if (room.gameState === null) {
      const idx = room.players.findIndex((p) => p.id === binding.playerId);
      if (idx !== -1) {
        room.players.splice(idx, 1);
      }
      if (room.players.length === 0) {
        this.rooms.delete(room.code);
        return null;
      }
      if (!room.players.some((p) => p.id === room.hostPlayerId)) {
        room.hostPlayerId = room.players[0].id;
      }
      return this.toSnapshot(room);
    }

    const player = room.players.find((p) => p.id === binding.playerId);
    if (player) {
      player.socketId = null;
      player.connected = false;
    }
    return this.toSnapshot(room);
  }

  private buildFilteredStates(room: InternalRoom): Map<string, GameState> {
    const map = new Map<string, GameState>();
    if (!room.gameState) {
      return map;
    }
    for (const player of room.players) {
      if (player.socketId && player.connected) {
        map.set(player.socketId, filterStateForPlayer(room.gameState, player.id));
      }
    }
    return map;
  }
}
