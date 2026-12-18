/**
 * Starts the real server (`node src/index.ts`, as Render does) on a free port and plays the
 * opening of an online match with 3 to 6 socket.io clients.
 */
import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getLegalSetupSettlementVertices } from '../../app/src/core/gameEngine.ts';
import type { SeatCount } from '../../app/src/core/gameOptions.ts';
import type { GameState } from '../../app/src/core/types.ts';
import type { RoomCallbackResult, RoomSnapshot, SessionJoinPayload } from './protocol.ts';

const SERVER_DIR = fileURLToPath(new URL('..', import.meta.url));

let server: ChildProcess;
let baseUrl: string;
const sockets: Socket[] = [];

/** `node src/index.ts` with PORT=0; the port comes from its "listening" line. */
function startServer(): Promise<string> {
  return new Promise((resolve, reject) => {
    server = spawn(process.execPath, ['src/index.ts'], {
      cwd: SERVER_DIR,
      env: { ...process.env, PORT: '0', HOST: '127.0.0.1', NODE_ENV: 'test' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    const onData = (chunk: Buffer) => {
      output += chunk.toString();
      const match = /listening on http:\/\/[^:]+:(\d+)/.exec(output);
      if (match) resolve(`http://127.0.0.1:${match[1]}`);
    };
    server.stdout?.on('data', onData);
    server.stderr?.on('data', onData);
    server.once('exit', (code) => reject(new Error(`Server exited (${code}):\n${output}`)));
    setTimeout(() => reject(new Error(`Server did not start:\n${output}`)), 15_000);
  });
}

function connect(): Promise<Socket> {
  const socket = io(baseUrl, { transports: ['websocket'], reconnection: false, forceNew: true });
  sockets.push(socket);
  return new Promise((resolve, reject) => {
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', reject);
  });
}

function emit<T>(socket: Socket, event: string, payload?: object): Promise<T> {
  return new Promise((resolve, reject) => {
    const onAck = (err: Error | null, res: RoomCallbackResult<T>) => {
      if (err) reject(err);
      else if (!res.ok) reject(new Error(`${event}: ${res.error}`));
      else resolve(res.data as T);
    };
    const timed = socket.timeout(5000);
    if (payload) timed.emit(event, payload, onAck);
    else timed.emit(event, onAck);
  });
}

/** Resolves with the first event that passes `accept`; registered before the cause is sent. */
function nextEvent<T>(socket: Socket, event: string, accept: (data: T) => boolean = () => true): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, listener);
      reject(new Error(`No '${event}' on ${socket.id}`));
    }, 5000);
    const listener = (data: T) => {
      if (!accept(data)) return;
      clearTimeout(timer);
      socket.off(event, listener);
      resolve(data);
    };
    socket.on(event, listener);
  });
}

beforeAll(async () => {
  baseUrl = await startServer();
}, 20_000);

afterAll(() => {
  for (const socket of sockets) socket.disconnect();
  server?.kill('SIGTERM');
});

describe('real server over socket.io', () => {
  it('answers /health with the runtime details', async () => {
    const res = await fetch(`${baseUrl}/health`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body).toMatchObject({ ok: true, node: process.version });
    expect(typeof body.uptimeSeconds).toBe('number');
    expect(typeof body.rooms).toBe('number');
    expect(body).toHaveProperty('version');
    expect(body).toHaveProperty('commit');
  });

  it.each([3, 4, 5, 6] as const)(
    'plays the opening of a %i-seat room and lets a guest come back with its token',
    async (seats: SeatCount) => {
      const host = await connect();
      const created = await emit<SessionJoinPayload>(host, 'createRoom', {
        playerName: 'Anfitrión',
        maxPlayers: seats,
      });
      const { code } = created.room;
      expect(code).toMatch(/^[A-Z]{4}$/);
      expect(created.room.maxPlayers).toBe(seats);

      const guests: { socket: Socket; session: SessionJoinPayload }[] = [];
      for (let idx = 1; idx < seats; idx++) {
        const socket = await connect();
        const session = await emit<SessionJoinPayload>(socket, 'joinRoom', {
          code: code.toLowerCase(),
          playerName: `Invitado ${idx}`,
        });
        guests.push({ socket, session });
      }

      // A room is full at its seat count
      const extra = await connect();
      await expect(
        emit(extra, 'joinRoom', { code, playerName: 'Sobra' }),
      ).rejects.toThrow();
      extra.disconnect();

      // The host cannot start before everyone is ready
      await expect(emit(host, 'startGame')).rejects.toThrow(/confirmar/);
      for (const { socket } of guests) await emit<RoomSnapshot>(socket, 'setReady', { ready: true });

      const everyone = [host, ...guests.map((guest) => guest.socket)];
      const states = everyone.map((socket) => nextEvent<GameState>(socket, 'gameState'));
      await emit(host, 'startGame');
      const firstStates = await Promise.all(states);
      for (const state of firstStates) {
        expect(state.players).toHaveLength(seats);
        expect(state.phase).toBe('SETUP_ROUND_1');
      }

      // Whoever has the turn places their first port, and everyone sees it
      const state = firstStates[0];
      const activeId = state.players[state.activePlayerIndex].id;
      const playerIds = [created.playerId, ...guests.map((guest) => guest.session.playerId)];
      const active = everyone[playerIds.indexOf(activeId)];
      const vertexId = getLegalSetupSettlementVertices(state)[0];
      const placed = everyone.map((socket) =>
        nextEvent<GameState>(socket, 'gameState', (next) => next.buildings[vertexId] !== undefined),
      );
      await emit(active, 'gameAction', { type: 'place_setup_settlement', vertexId });
      for (const next of await Promise.all(placed)) {
        expect(next.buildings[vertexId]?.ownerId).toBe(activeId);
      }

      // Someone out of turn is refused
      const idle = everyone.find((socket) => socket !== active)!;
      await expect(
        emit(idle, 'gameAction', { type: 'place_setup_settlement', vertexId }),
      ).rejects.toThrow();

      // A guest drops and comes back with its session token, to the same seat
      const leaving = guests[guests.length - 1];
      const dropped = nextEvent<RoomSnapshot>(host, 'roomUpdated', (room) =>
        room.players.some((p) => p.id === leaving.session.playerId && !p.connected),
      );
      leaving.socket.disconnect();
      await dropped;

      const back = await connect();
      const rejoined = await emit<SessionJoinPayload>(back, 'joinRoom', {
        code,
        playerName: leaving.session.room.players.at(-1)?.name ?? 'Invitado',
        sessionToken: leaving.session.sessionToken,
      });
      expect(rejoined.reconnected).toBe(true);
      expect(rejoined.playerId).toBe(leaving.session.playerId);
      expect(rejoined.gameState?.buildings[vertexId]?.ownerId).toBe(activeId);
      expect(rejoined.room.players.find((p) => p.id === rejoined.playerId)?.connected).toBe(true);

      // Without the token, the started match keeps strangers out
      const stranger = await connect();
      await expect(
        emit(stranger, 'joinRoom', { code, playerName: 'Intruso' }),
      ).rejects.toThrow();

      for (const socket of [...everyone, back, stranger]) socket.disconnect();
    },
    20_000,
  );
});
