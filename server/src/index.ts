import { createServer } from 'node:http';
import cors from 'cors';
import express from 'express';
import { Server } from 'socket.io';
import type { CaptainId } from '../../app/src/core/captains.ts';
import type { GameOptions } from '../../app/src/core/gameOptions.ts';
import type {
  ClientGameAction,
  RoomCallbackResult,
  SessionJoinPayload,
} from './protocol.ts';
import { RoomManager } from './roomManager.ts';

const PORT = Number(process.env.PORT ?? 3001);

const app = express();
app.use(cors({ origin: true }));
app.use(express.json());

app.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'catan-authoritative-server' });
});

const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: true,
    methods: ['GET', 'POST'],
  },
});

const roomManager = new RoomManager();

io.on('connection', (socket) => {
  socket.on(
    'createRoom',
    (
      payload: {
        readonly playerName: string;
        readonly maxPlayers?: 3 | 4;
        readonly captainId?: CaptainId;
        readonly options?: Partial<GameOptions>;
      },
      ack?: (res: RoomCallbackResult<SessionJoinPayload>) => void,
    ) => {
      try {
        const result = roomManager.createRoom(
          socket.id,
          payload.playerName,
          payload.maxPlayers ?? 4,
          payload.captainId,
          payload.options,
        );
        socket.join(result.room.code);
        io.to(result.room.code).emit('roomUpdated', result.room);
        ack?.({ ok: true, data: result });
      } catch (err) {
        ack?.({
          ok: false,
          error: err instanceof Error ? err.message : 'Error al crear la sala.',
        });
      }
    },
  );

  socket.on(
    'selectCaptain',
    (
      payload: { readonly captainId: CaptainId },
      ack?: (res: RoomCallbackResult) => void,
    ) => {
      try {
        const binding = roomManager.getSocketBinding(socket.id);
        if (!binding) {
          throw new Error('No perteneces a ninguna sala.');
        }
        const snapshot = roomManager.selectCaptain(
          binding.roomCode,
          binding.playerId,
          payload.captainId,
        );
        io.to(snapshot.code).emit('roomUpdated', snapshot);
        ack?.({ ok: true, data: snapshot });
      } catch (err) {
        ack?.({
          ok: false,
          error: err instanceof Error ? err.message : 'Error al elegir Capitán.',
        });
      }
    },
  );

  socket.on(
    'updateRoomOptions',
    (
      payload: { readonly options: Partial<GameOptions> },
      ack?: (res: RoomCallbackResult) => void,
    ) => {
      try {
        const binding = roomManager.getSocketBinding(socket.id);
        if (!binding) {
          throw new Error('No perteneces a ninguna sala.');
        }
        const snapshot = roomManager.updateRoomOptions(
          binding.roomCode,
          binding.playerId,
          payload.options,
        );
        io.to(snapshot.code).emit('roomUpdated', snapshot);
        ack?.({ ok: true, data: snapshot });
      } catch (err) {
        ack?.({
          ok: false,
          error: err instanceof Error ? err.message : 'Error al cambiar las opciones.',
        });
      }
    },
  );

  socket.on(
    'setReady',
    (
      payload: { readonly ready: boolean },
      ack?: (res: RoomCallbackResult) => void,
    ) => {
      try {
        const binding = roomManager.getSocketBinding(socket.id);
        if (!binding) {
          throw new Error('No perteneces a ninguna sala.');
        }
        const snapshot = roomManager.setReady(
          binding.roomCode,
          binding.playerId,
          payload.ready,
        );
        io.to(snapshot.code).emit('roomUpdated', snapshot);
        ack?.({ ok: true, data: snapshot });
      } catch (err) {
        ack?.({
          ok: false,
          error: err instanceof Error ? err.message : 'Error al confirmar.',
        });
      }
    },
  );

  socket.on(
    'joinRoom',
    (
      payload: {
        readonly code: string;
        readonly playerName: string;
        readonly sessionToken?: string;
      },
      ack?: (res: RoomCallbackResult<SessionJoinPayload>) => void,
    ) => {
      try {
        const result = roomManager.joinRoom(
          socket.id,
          payload.code,
          payload.playerName,
          payload.sessionToken,
        );
        socket.join(result.room.code);
        io.to(result.room.code).emit('roomUpdated', result.room);
        if (result.gameState) {
          socket.emit('gameState', result.gameState);
        }
        ack?.({ ok: true, data: result });
      } catch (err) {
        ack?.({
          ok: false,
          error: err instanceof Error ? err.message : 'Error al unirse a la sala.',
        });
      }
    },
  );

  socket.on(
    'startGame',
    (ack?: (res: RoomCallbackResult<{ readonly started: true }>) => void) => {
      try {
        const binding = roomManager.getSocketBinding(socket.id);
        if (!binding) {
          throw new Error('No perteneces a ninguna sala.');
        }
        const { snapshot, stateBySocketId } = roomManager.startGame(
          binding.roomCode,
          binding.playerId,
        );
        io.to(snapshot.code).emit('roomUpdated', snapshot);
        for (const [targetSocketId, filteredState] of stateBySocketId) {
          io.to(targetSocketId).emit('gameState', filteredState);
        }
        ack?.({ ok: true, data: { started: true } });
      } catch (err) {
        ack?.({
          ok: false,
          error: err instanceof Error ? err.message : 'Error al iniciar partida.',
        });
      }
    },
  );

  socket.on(
    'gameAction',
    (
      action: ClientGameAction,
      ack?: (res: RoomCallbackResult<{ readonly accepted: true }>) => void,
    ) => {
      try {
        const binding = roomManager.getSocketBinding(socket.id);
        if (!binding) {
          throw new Error('Sesión no vinculada a ninguna sala.');
        }
        const { snapshot, stateBySocketId } = roomManager.handlePlayerAction(
          binding.roomCode,
          binding.playerId,
          action,
        );
        io.to(snapshot.code).emit('roomUpdated', snapshot);
        for (const [targetSocketId, filteredState] of stateBySocketId) {
          io.to(targetSocketId).emit('gameState', filteredState);
        }
        ack?.({ ok: true, data: { accepted: true } });
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Acción rechazada por el servidor.';
        socket.emit('actionError', message);
        ack?.({ ok: false, error: message });
      }
    },
  );

  socket.on('leaveRoom', () => {
    const binding = roomManager.getSocketBinding(socket.id);
    if (!binding) {
      return;
    }
    socket.leave(binding.roomCode);
    const snapshot = roomManager.leaveRoom(socket.id);
    if (snapshot) {
      io.to(snapshot.code).emit('roomUpdated', snapshot);
    }
  });

  socket.on('disconnect', () => {
    const snapshot = roomManager.disconnectSocket(socket.id);
    if (snapshot) {
      io.to(snapshot.code).emit('roomUpdated', snapshot);
    }
  });
});

httpServer.listen(PORT, () => {
  console.log(`Catan authoritative server listening on http://localhost:${PORT}`);
});
