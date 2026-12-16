import { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';
import type { CaptainId } from '../core/captains.ts';
import { DEFAULT_GAME_OPTIONS } from '../core/gameOptions.ts';
import type { GameOptions } from '../core/gameOptions.ts';
import type { GameState, ResourceHand, ResourceType } from '../core/types.ts';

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
  | { readonly type: 'build_settlement'; readonly vertexId: string }
  | { readonly type: 'build_city'; readonly vertexId: string }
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
  | { readonly type: 'ACCEPT_PLAYER_TRADE' }
  | { readonly type: 'REJECT_PLAYER_TRADE' }
  | {
      readonly type: 'COUNTER_PLAYER_TRADE';
      readonly offering: ResourceHand;
      readonly requesting: ResourceHand;
    }
  | { readonly type: 'discard_resources'; readonly discard: ResourceHand }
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
}

export interface OnlineRoomSnapshot {
  readonly code: string;
  readonly hostPlayerId: string;
  readonly maxPlayers: 3 | 4;
  readonly started: boolean;
  /** Absent when talking to a server deployed before lobby options existed. */
  readonly options?: GameOptions;
  readonly players: readonly OnlineRoomPlayer[];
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

export function useMultiplayerGame(serverUrl?: string) {
  const resolvedUrl =
    serverUrl ??
    (import.meta.env.VITE_SERVER_URL as string | undefined) ??
    'http://localhost:3001';

  const socketRef = useRef<Socket | null>(null);
  const [connected, setConnected] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [room, setRoom] = useState<OnlineRoomSnapshot | null>(null);
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savedSession, setSavedSession] = useState<StoredSession | null>(() =>
    readStoredSession(),
  );

  const ensureSocket = useCallback((): Promise<Socket> => {
    const existing = socketRef.current;
    if (existing && existing.connected) {
      return Promise.resolve(existing);
    }

    setConnecting(true);
    setError(null);

    return new Promise((resolve, reject) => {
      const socket =
        existing ??
        io(resolvedUrl, {
          transports: ['websocket', 'polling'],
          reconnection: true,
          reconnectionAttempts: 8,
          timeout: 6000,
        });

      if (!existing) {
        socketRef.current = socket;

        socket.on('connect', () => {
          setConnected(true);
          setConnecting(false);
          const stored = readStoredSession();
          if (stored && socketRef.current) {
            socketRef.current.emit(
              'joinRoom',
              {
                code: stored.roomCode,
                playerName: stored.playerName,
                sessionToken: stored.sessionToken,
              },
              (res: ServerAck<SessionJoinResponse>) => {
                if (res.ok && res.data) {
                  setRoom(res.data.room);
                  setPlayerId(res.data.playerId);
                  setSessionToken(res.data.sessionToken);
                  if (res.data.gameState) {
                    setGameState(res.data.gameState);
                  }
                }
              },
            );
          }
        });

        socket.on('disconnect', () => {
          setConnected(false);
        });

        socket.on('roomUpdated', (snapshot: OnlineRoomSnapshot) => {
          setRoom(snapshot);
        });

        socket.on('gameState', (nextState: GameState) => {
          setGameState(nextState);
        });

        socket.on('actionError', (message: string) => {
          setError(message);
        });
      }

      const onConnect = () => {
        cleanup();
        setConnected(true);
        setConnecting(false);
        resolve(socket);
      };

      const onError = (err: Error) => {
        cleanup();
        setConnecting(false);
        const msg = `No se pudo conectar al servidor (${resolvedUrl}): ${err.message}`;
        setError(msg);
        reject(new Error(msg));
      };

      const cleanup = () => {
        socket.off('connect', onConnect);
        socket.off('connect_error', onError);
      };

      socket.once('connect', onConnect);
      socket.once('connect_error', onError);
      if (!socket.connected) {
        socket.connect();
      }
    });
  }, [resolvedUrl]);

  useEffect(() => {
    return () => {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
    };
  }, []);

  const createRoom = useCallback(
    async (
      playerName: string,
      maxPlayers: 3 | 4 = 4,
      captainId: CaptainId = 'cartographer',
      options: GameOptions = DEFAULT_GAME_OPTIONS,
    ) => {
      const socket = await ensureSocket();
      return new Promise<SessionJoinResponse>((resolve, reject) => {
        socket.emit(
          'createRoom',
          { playerName, maxPlayers, captainId, options },
          (res: ServerAck<SessionJoinResponse>) => {
            if (!res.ok || !res.data) {
              const msg = res.error ?? 'Error al crear la sala.';
              setError(msg);
              reject(new Error(msg));
              return;
            }
            const data = res.data;
            setRoom(data.room);
            setPlayerId(data.playerId);
            setSessionToken(data.sessionToken);
            setGameState(data.gameState);
            const nextStored: StoredSession = {
              roomCode: data.room.code,
              playerId: data.playerId,
              playerName: playerName.trim() || 'Navegante',
              sessionToken: data.sessionToken,
            };
            writeStoredSession(nextStored);
            setSavedSession(nextStored);
            resolve(data);
          },
        );
      });
    },
    [ensureSocket],
  );

  const joinRoom = useCallback(
    async (code: string, playerName: string, tokenOverride?: string) => {
      const socket = await ensureSocket();
      return new Promise<SessionJoinResponse>((resolve, reject) => {
        socket.emit(
          'joinRoom',
          { code, playerName, sessionToken: tokenOverride },
          (res: ServerAck<SessionJoinResponse>) => {
            if (!res.ok || !res.data) {
              const msg = res.error ?? 'No se pudo entrar en la sala.';
              setError(msg);
              reject(new Error(msg));
              return;
            }
            const data = res.data;
            setRoom(data.room);
            setPlayerId(data.playerId);
            setSessionToken(data.sessionToken);
            setGameState(data.gameState);
            const nextStored: StoredSession = {
              roomCode: data.room.code,
              playerId: data.playerId,
              playerName: playerName.trim() || 'Navegante',
              sessionToken: data.sessionToken,
            };
            writeStoredSession(nextStored);
            setSavedSession(nextStored);
            resolve(data);
          },
        );
      });
    },
    [ensureSocket],
  );

  const selectCaptain = useCallback(
    async (captainId: CaptainId) => {
      const socket = await ensureSocket();
      return new Promise<void>((resolve, reject) => {
        socket.emit(
          'selectCaptain',
          { captainId },
          (res: ServerAck<OnlineRoomSnapshot>) => {
            if (!res.ok || !res.data) {
              const msg = res.error ?? 'No se pudo cambiar de Capitán.';
              setError(msg);
              reject(new Error(msg));
              return;
            }
            setRoom(res.data);
            resolve();
          },
        );
      });
    },
    [ensureSocket],
  );

  const updateRoomOptions = useCallback(
    async (options: GameOptions) => {
      const socket = await ensureSocket();
      socket.emit(
        'updateRoomOptions',
        { options },
        (res: ServerAck<OnlineRoomSnapshot>) => {
          if (res.ok && res.data) {
            setRoom(res.data);
          } else {
            setError(res.error ?? 'No se pudieron cambiar las opciones.');
          }
        },
      );
    },
    [ensureSocket],
  );

  const setReady = useCallback(
    async (ready: boolean) => {
      const socket = await ensureSocket();
      socket.emit('setReady', { ready }, (res: ServerAck<OnlineRoomSnapshot>) => {
        if (res.ok && res.data) {
          setRoom(res.data);
        } else {
          setError(res.error ?? 'No se pudo confirmar.');
        }
      });
    },
    [ensureSocket],
  );

  const resumeSavedSession = useCallback(async () => {
    if (!savedSession) {
      return null;
    }
    return joinRoom(
      savedSession.roomCode,
      savedSession.playerName,
      savedSession.sessionToken,
    );
  }, [joinRoom, savedSession]);

  const startGame = useCallback(async () => {
    const socket = await ensureSocket();
    return new Promise<void>((resolve, reject) => {
      socket.emit('startGame', (res: ServerAck<{ readonly started: true }>) => {
        if (!res.ok) {
          const msg = res.error ?? 'No se pudo iniciar la partida.';
          setError(msg);
          reject(new Error(msg));
          return;
        }
        resolve();
      });
    });
  }, [ensureSocket]);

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

  const leaveRoom = useCallback(() => {
    if (socketRef.current && socketRef.current.connected) {
      socketRef.current.emit('leaveRoom');
    }
    writeStoredSession(null);
    setSavedSession(null);
    setRoom(null);
    setPlayerId(null);
    setSessionToken(null);
    setGameState(null);
    setError(null);
  }, []);

  const clearError = useCallback(() => setError(null), []);

  return {
    connected,
    connecting,
    room,
    playerId,
    sessionToken,
    gameState,
    error,
    savedSession,
    createRoom,
    joinRoom,
    selectCaptain,
    updateRoomOptions,
    setReady,
    resumeSavedSession,
    startGame,
    sendAction,
    leaveRoom,
    clearError,
  };
}
