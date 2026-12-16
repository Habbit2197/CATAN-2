import { useCallback, useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import type { CaptainId } from '../core/captains.ts';
import { DEFAULT_GAME_OPTIONS } from '../core/gameOptions.ts';
import type { GameOptions, SeatCount } from '../core/gameOptions.ts';
import { getReactionText, REACTION_VISIBLE_MS } from '../core/reactions.ts';
import type { ReactionEvent, ReactionId } from '../core/reactions.ts';
import type {
  BotLevel,
  EnclaveType,
  GameState,
  ResourceHand,
  ResourceType,
  TeamId,
} from '../core/types.ts';
import { getT } from '../i18n/index.ts';

export type MultiplayerGameAction =
  | { readonly type: 'place_setup_settlement'; readonly vertexId: string }
  | { readonly type: 'place_setup_road'; readonly edgeId: string }
  | { readonly type: 'roll_dice' }
  | {
      readonly type: 'move_robber';
      readonly hexId: string;
      readonly victimId?: string;
      readonly chosenResource?: ResourceType;
    }
  | {
      readonly type: 'steal_from_victim';
      readonly victimId: string;
      readonly chosenResource?: ResourceType;
    }
  | {
      readonly type: 'build_road';
      readonly edgeId: string;
      readonly waivedResource?: 'wood' | 'brick';
    }
  /** «Rutas y Corsarios» only, as the other two below. */
  | { readonly type: 'build_ship'; readonly edgeId: string }
  /** Instead of 'move_robber', after a 7 or a Vigía. */
  | {
      readonly type: 'move_pirate';
      readonly hexId: string;
      readonly victimId?: string;
      readonly chosenResource?: ResourceType;
    }
  /** Anyone owed by an Islote de Obsidiana answers, also out of turn. */
  | { readonly type: 'choose_islet_resource'; readonly resource: ResourceType }
  | { readonly type: 'build_settlement'; readonly vertexId: string }
  | {
      readonly type: 'build_city';
      readonly vertexId: string;
      /** Required in «Islas de Obsidiana», absent in «Travesía Clásica». */
      readonly enclave?: EnclaveType;
    }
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
  | {
      readonly type: 'PROPOSE_PLAYER_TRADE';
      readonly toPlayerId: string | null;
      readonly offering: ResourceHand;
      readonly requesting: ResourceHand;
    }
  /** `offerId` guards against answering an offer that was replaced meanwhile. */
  | { readonly type: 'ACCEPT_PLAYER_TRADE'; readonly offerId?: string }
  | { readonly type: 'REJECT_PLAYER_TRADE'; readonly offerId?: string }
  | {
      readonly type: 'CONFIRM_PLAYER_TRADE';
      readonly withPlayerId: string;
      readonly offerId?: string;
    }
  | {
      readonly type: 'COUNTER_PLAYER_TRADE';
      readonly offerId?: string;
      readonly offering: ResourceHand;
      readonly requesting: ResourceHand;
    }
  | { readonly type: 'discard_resources'; readonly discard: ResourceHand }
  /** Also passes in the special build of 5-6 player matches. */
  | { readonly type: 'end_turn' };

export interface OnlineRoomPlayer {
  readonly id: string;
  readonly name: string;
  readonly color: string;
  readonly captainId: CaptainId;
  readonly connected: boolean;
  readonly isHost: boolean;
  /** Absent on servers deployed before the ready check existed. */
  readonly ready?: boolean;
  readonly isBot?: boolean;
  readonly botLevel?: BotLevel;
  /** Only while the room is set to «Alianzas». */
  readonly teamId?: TeamId;
}

export interface OnlineRoomSnapshot {
  readonly code: string;
  readonly hostPlayerId: string;
  readonly maxPlayers: SeatCount;
  readonly started: boolean;
  /** Absent when talking to a server deployed before lobby options existed. */
  readonly options?: GameOptions;
  readonly players: readonly OnlineRoomPlayer[];
  /** Time left when the snapshot was sent; null or absent while no clock is running. */
  readonly turnRemainingMs?: number | null;
}

interface SessionJoinResponse {
  readonly room: OnlineRoomSnapshot;
  readonly playerId: string;
  readonly sessionToken: string;
  readonly reconnected: boolean;
  readonly gameState: GameState | null;
}

interface ServerAck<T> {
  readonly ok: boolean;
  readonly data?: T;
  readonly error?: string;
}

interface StoredSession {
  readonly roomCode: string;
  readonly playerId: string;
  readonly playerName: string;
  readonly sessionToken: string;
}

const STORAGE_KEY = 'catan-archipelago-session-v1';

function readStoredSession(): StoredSession | null {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSession>;
    if (
      typeof parsed.roomCode === 'string' &&
      typeof parsed.playerId === 'string' &&
      typeof parsed.playerName === 'string' &&
      typeof parsed.sessionToken === 'string'
    ) {
      return {
        roomCode: parsed.roomCode,
        playerId: parsed.playerId,
        playerName: parsed.playerName,
        sessionToken: parsed.sessionToken,
      };
    }
    return null;
  } catch {
    return null;
  }
}

function writeStoredSession(session: StoredSession | null): void {
  try {
    if (!session) {
      window.sessionStorage.removeItem(STORAGE_KEY);
    } else {
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    }
  } catch {
    // Ignore storage restriction
  }
}

/**
 * - idle: no socket (or it gave up)
 * - connecting: first connection; a sleeping Render instance takes up to a minute
 * - reconnecting: the link dropped and socket.io keeps retrying
 */
export type ConnectionStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting';

/** Long enough for a cold start of the server on Render. */
const CONNECT_DEADLINE_MS = 75_000;
const ACK_TIMEOUT_MS = 12_000;

interface PendingConnection {
  readonly promise: Promise<Socket>;
  readonly resolve: (socket: Socket) => void;
  readonly reject: (error: Error) => void;
  readonly timer: number;
}

/** A reaction on screen; `key` tells repeated ones apart. */
export interface ActiveReaction extends ReactionEvent {
  readonly key: number;
}

export function useMultiplayerGame(serverUrl?: string) {
  const resolvedUrl =
    serverUrl ??
    (import.meta.env.VITE_SERVER_URL as string | undefined) ??
    'http://localhost:3001';

  const socketRef = useRef<Socket | null>(null);
  const pendingRef = useRef<PendingConnection | null>(null);
  /** Seat to claim on every (re)connection; null while not in a room. */
  const seatRef = useRef<StoredSession | null>(null);
  const [status, setStatus] = useState<ConnectionStatus>('idle');
  const [isResuming, setIsResuming] = useState(() => readStoredSession() !== null);
  const [room, setRoomSnapshot] = useState<OnlineRoomSnapshot | null>(null);
  /** End of the running turn clock in this device's time; null without a clock. */
  const [turnDeadlineAt, setTurnDeadlineAt] = useState<number | null>(null);
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [reactions, setReactions] = useState<readonly ActiveReaction[]>([]);
  const reactionKeyRef = useRef(0);
  const [error, setError] = useState<string | null>(null);
  const [savedSession, setSavedSession] = useState<StoredSession | null>(() =>
    readStoredSession(),
  );

  const setRoom = useCallback((snapshot: OnlineRoomSnapshot | null) => {
    setRoomSnapshot(snapshot);
    const remaining = snapshot?.turnRemainingMs ?? null;
    setTurnDeadlineAt(remaining === null ? null : Date.now() + remaining);
  }, []);

  const enterRoom = useCallback((data: SessionJoinResponse, playerName: string) => {
    const seat: StoredSession = {
      roomCode: data.room.code,
      playerId: data.playerId,
      playerName: playerName.trim() || getT().menu.navigator,
      sessionToken: data.sessionToken,
    };
    seatRef.current = seat;
    writeStoredSession(seat);
    setSavedSession(seat);
    setRoom(data.room);
    setPlayerId(data.playerId);
    setSessionToken(data.sessionToken);
    setGameState(data.gameState);
    setIsResuming(false);
  }, [setRoom]);

  const forgetRoom = useCallback(() => {
    seatRef.current = null;
    writeStoredSession(null);
    setSavedSession(null);
    setRoom(null);
    setPlayerId(null);
    setSessionToken(null);
    setGameState(null);
    setReactions([]);
    setIsResuming(false);
  }, [setRoom]);

  /** Claims the current seat with its token, after a page reload or a dropped link. */
  const claimSeat = useCallback(
    (socket: Socket) => {
      const seat = seatRef.current;
      if (!seat) return;
      socket.emit(
        'joinRoom',
        { code: seat.roomCode, playerName: seat.playerName, sessionToken: seat.sessionToken },
        (res: ServerAck<SessionJoinResponse>) => {
          if (seatRef.current !== seat) return;
          if (res.ok && res.data) {
            enterRoom(res.data, seat.playerName);
          } else {
            // Rooms live in the server's memory, so they vanish when it restarts
            forgetRoom();
            setError(`La sala ${seat.roomCode} ya no está activa.`);
          }
        },
      );
    },
    [enterRoom, forgetRoom],
  );

  /** Drops the socket and any attempt in progress. The saved session is kept. */
  const disconnect = useCallback(() => {
    const pending = pendingRef.current;
    pendingRef.current = null;
    if (pending) {
      window.clearTimeout(pending.timer);
      pending.reject(new Error('Conexión cancelada.'));
    }
    const socket = socketRef.current;
    socketRef.current = null;
    seatRef.current = null;
    if (socket) {
      socket.off();
      socket.disconnect();
    }
    setStatus('idle');
    setIsResuming(false);
  }, []);

  const ensureSocket = useCallback((): Promise<Socket> => {
    const existing = socketRef.current;
    if (existing?.connected) {
      return Promise.resolve(existing);
    }
    if (pendingRef.current) {
      return pendingRef.current.promise;
    }

    setError(null);
    let resolve!: (socket: Socket) => void;
    let reject!: (error: Error) => void;
    const promise = new Promise<Socket>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    const timer = window.setTimeout(() => {
      pendingRef.current = null;
      const message = 'No se pudo conectar con el servidor. Comprueba tu conexión e inténtalo de nuevo.';
      reject(new Error(message));
      // A link that worked before keeps retrying in the background
      if (!existing) disconnect();
      setError(message);
    }, CONNECT_DEADLINE_MS);
    const attempt: PendingConnection = { promise, resolve, reject, timer };
    pendingRef.current = attempt;

    if (existing) {
      if (!existing.active) existing.connect();
      return promise;
    }

    setStatus('connecting');
    const open = ({ io }: typeof import('socket.io-client')) => {
      // Cancelled while the library was being downloaded
      if (pendingRef.current !== attempt) return;
      const socket = io(resolvedUrl, {
        transports: ['websocket', 'polling'],
        reconnection: true,
        reconnectionDelayMax: 5000,
        timeout: 20_000,
      });
      socketRef.current = socket;

      socket.on('connect', () => {
        setStatus('connected');
        claimSeat(socket);
        const pending = pendingRef.current;
        pendingRef.current = null;
        if (pending) {
          window.clearTimeout(pending.timer);
          pending.resolve(socket);
        }
      });
      socket.on('disconnect', () => setStatus('reconnecting'));
      socket.on('roomUpdated', (snapshot: OnlineRoomSnapshot) => setRoom(snapshot));
      socket.on('gameState', (nextState: GameState) => setGameState(nextState));
      socket.on('reaction', ({ playerId: senderId, reactionId }: ReactionEvent) => {
        // A newer server could send one this version does not know
        if (getReactionText(reactionId) === null) return;
        reactionKeyRef.current += 1;
        const key = reactionKeyRef.current;
        setReactions((prev) => [...prev.filter((r) => r.playerId !== senderId), { key, playerId: senderId, reactionId }]);
        window.setTimeout(() => setReactions((prev) => prev.filter((r) => r.key !== key)), REACTION_VISIBLE_MS);
      });
      socket.on('actionError', (message: string) => setError(message));
    };
    // Only online matches need it, so it stays out of the main bundle
    import('socket.io-client').then(open, () => {
      if (pendingRef.current !== attempt) return;
      disconnect();
      setError('No se pudo conectar. Comprueba tu conexión a internet.');
    });

    return promise;
  }, [claimSeat, disconnect, resolvedUrl, setRoom]);

  /** Emits an acknowledged event; failures reach the player through `error`. */
  const request = useCallback(
    async <T>(event: string, payload: object | null, fallbackError: string): Promise<T> => {
      const socket = await ensureSocket();
      return new Promise<T>((resolve, reject) => {
        const onAck = (timeoutError: Error | null, res?: ServerAck<T>) => {
          if (!timeoutError && res?.ok) {
            resolve(res.data as T);
            return;
          }
          if (socketRef.current !== socket) {
            reject(new Error('Conexión cancelada.'));
            return;
          }
          const message = timeoutError
            ? 'El servidor no responde. Inténtalo de nuevo.'
            : (res?.error ?? fallbackError);
          setError(message);
          reject(new Error(message));
        };
        const timed = socket.timeout(ACK_TIMEOUT_MS);
        if (payload) {
          timed.emit(event, payload, onAck);
        } else {
          timed.emit(event, onAck);
        }
      });
    },
    [ensureSocket],
  );

  const resumeSavedSession = useCallback(async () => {
    const stored = readStoredSession();
    if (!stored) return;
    seatRef.current = stored;
    setIsResuming(true);
    const socket = socketRef.current;
    if (socket?.connected) {
      claimSeat(socket);
    } else {
      // The 'connect' handler claims the seat
      await ensureSocket();
    }
  }, [claimSeat, ensureSocket]);

  // A reload drops the socket but not the seat: go straight back to the active room
  useEffect(() => {
    resumeSavedSession().catch(() => {});
    return disconnect;
  }, [disconnect, resumeSavedSession]);

  const createRoom = useCallback(
    async (
      playerName: string,
      maxPlayers: SeatCount = 4,
      captainId: CaptainId = 'cartographer',
      options: GameOptions = DEFAULT_GAME_OPTIONS,
    ) => {
      const data = await request<SessionJoinResponse>(
        'createRoom',
        { playerName, maxPlayers, captainId, options },
        'Error al crear la sala.',
      );
      enterRoom(data, playerName);
      return data;
    },
    [enterRoom, request],
  );

  const joinRoom = useCallback(
    async (code: string, playerName: string) => {
      const data = await request<SessionJoinResponse>(
        'joinRoom',
        { code, playerName },
        'No se pudo entrar en la sala.',
      );
      enterRoom(data, playerName);
      return data;
    },
    [enterRoom, request],
  );

  const selectCaptain = useCallback(
    async (captainId: CaptainId) => {
      setRoom(
        await request<OnlineRoomSnapshot>(
          'selectCaptain',
          { captainId },
          'No se pudo cambiar de Capitán.',
        ),
      );
    },
    [request, setRoom],
  );

  /** «Alianzas»: one's own seat, or any other for the host. */
  const selectTeam = useCallback(
    async (teamId: TeamId, seatPlayerId: string) => {
      setRoom(
        await request<OnlineRoomSnapshot>(
          'selectTeam',
          { teamId, playerId: seatPlayerId },
          'No se pudo cambiar de equipo.',
        ),
      );
    },
    [request, setRoom],
  );

  const updateRoomOptions = useCallback(
    async (options: GameOptions) => {
      setRoom(
        await request<OnlineRoomSnapshot>(
          'updateRoomOptions',
          { options },
          'No se pudieron cambiar las opciones.',
        ),
      );
    },
    [request, setRoom],
  );

  const setReady = useCallback(
    async (ready: boolean) => {
      setRoom(
        await request<OnlineRoomSnapshot>('setReady', { ready }, 'No se pudo confirmar.'),
      );
    },
    [request, setRoom],
  );

  const addBot = useCallback(
    async (botLevel: BotLevel) => {
      setRoom(
        await request<OnlineRoomSnapshot>('addBot', { botLevel }, 'No se pudo añadir la IA.'),
      );
    },
    [request, setRoom],
  );

  /** Host only: frees the seat of a bot or of a guest who lost the connection. */
  const removeSeat = useCallback(
    async (seatPlayerId: string) => {
      setRoom(
        await request<OnlineRoomSnapshot>(
          'removeSeat',
          { playerId: seatPlayerId },
          'No se pudo liberar el puesto.',
        ),
      );
    },
    [request, setRoom],
  );

  const startGame = useCallback(async () => {
    await request<{ readonly started: true }>('startGame', null, 'No se pudo iniciar la partida.');
  }, [request]);

  const sendAction = useCallback(
    (action: MultiplayerGameAction) => {
      const socket = socketRef.current;
      if (!socket || !socket.connected) {
        setError('Sin conexión con el servidor. Intentando reconectar...');
        return;
      }
      setError(null);
      socket.emit(
        'gameAction',
        action,
        (res: ServerAck<{ readonly accepted: true }>) => {
          if (!res.ok && res.error) {
            setError(res.error);
          }
        },
      );
    },
    [],
  );

  /** The bubble appears when the server relays it, for the sender as for everyone else. */
  const sendReaction = useCallback((reactionId: ReactionId) => {
    const socket = socketRef.current;
    if (!socket?.connected) return;
    socket.emit('sendReaction', { reactionId }, (res: ServerAck<{ readonly accepted: true }>) => {
      if (!res.ok && res.error) setError(res.error);
    });
  }, []);

  const leaveRoom = useCallback(() => {
    if (socketRef.current?.connected) {
      socketRef.current.emit('leaveRoom');
    }
    forgetRoom();
    setError(null);
  }, [forgetRoom]);

  const clearError = useCallback(() => setError(null), []);

  return {
    status,
    connected: status === 'connected',
    connecting: status === 'connecting',
    isResuming,
    connect: ensureSocket,
    disconnect,
    room,
    turnDeadlineAt,
    playerId,
    sessionToken,
    gameState,
    error,
    savedSession,
    createRoom,
    joinRoom,
    selectCaptain,
    selectTeam,
    updateRoomOptions,
    setReady,
    addBot,
    removeSeat,
    resumeSavedSession,
    startGame,
    sendAction,
    reactions,
    sendReaction,
    leaveRoom,
    clearError,
  };
}
