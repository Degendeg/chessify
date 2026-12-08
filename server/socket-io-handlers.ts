import type { Server, Socket } from "socket.io";
import type {
  ClientToServerEvents,
  ServerToClientEvents,
} from "../src/lib/game-types";
import { GameManager } from "./game-manager";

type GameSocket = Socket<ClientToServerEvents, ServerToClientEvents>;
type GameServer = Server<ClientToServerEvents, ServerToClientEvents>;
export type GameManagerOperation = <T>(
  operation: (games: GameManager) => T,
) => Promise<T>;

const operationFailed = "Spelservern kunde inte hantera begäran. Försök igen.";

async function runSafely<T>(
  socket: GameSocket,
  operation: () => Promise<T>,
): Promise<{ ok: true; value: T } | { ok: false }> {
  try {
    return { ok: true, value: await operation() };
  } catch (error) {
    console.error("Socket.IO game operation failed:", error);
    socket.emit("room:error", operationFailed);
    return { ok: false };
  }
}

export function attachGameHandlers(
  io: GameServer,
  withGames: GameManagerOperation,
): void {
  io.on("connection", (socket) => {
    let roomCode: string | null = null;

    socket.on("room:create", (profile, callback) => {
      void runSafely(socket, async () => {
        const result = await withGames((games) =>
          games.create(socket.id, profile),
        );
        if (!result.ok) {
          callback(result);
          return;
        }
        roomCode = result.snapshot.code;
        await socket.join(roomCode);
        callback(result);
        io.to(roomCode).emit("room:update", result.snapshot);
      }).then((operation) => {
        if (!operation.ok) {
          callback({ ok: false, error: operationFailed });
        }
      });
    });

    socket.on("room:join", (input, callback) => {
      void runSafely(socket, async () => {
        const result = await withGames((games) =>
          games.join(socket.id, input.code, input, input.token),
        );
        if (!result.ok) {
          callback(result);
          return;
        }
        roomCode = result.snapshot.code;
        await socket.join(roomCode);
        callback(result);
        io.to(roomCode).emit("room:update", result.snapshot);
      }).then((operation) => {
        if (!operation.ok) {
          callback({ ok: false, error: operationFailed });
        }
      });
    });

    socket.on("game:move", (input, callback) => {
      void runSafely(socket, async () => {
        const code = roomCode;
        const { result, snapshot } = await withGames((games) => {
          const result = games.makeMove(socket.id, input);
          return {
            result,
            snapshot: result.ok && code ? games.snapshot(code) : null,
          };
        });
        if (result.ok && code && snapshot) io.to(code).emit("room:update", snapshot);
        callback(result);
      }).then((operation) => {
        if (!operation.ok) {
          callback({ ok: false, error: operationFailed });
        }
      });
    });

    socket.on("game:restart", (callback) => {
      void runSafely(socket, async () => {
        const code = roomCode;
        const { result, snapshot } = await withGames((games) => {
          const result = games.restart(socket.id);
          return {
            result,
            snapshot: result.ok && code ? games.snapshot(code) : null,
          };
        });
        if (result.ok && code && snapshot) io.to(code).emit("room:update", snapshot);
        callback(result);
      }).then((operation) => {
        if (!operation.ok) {
          callback({ ok: false, error: operationFailed });
        }
      });
    });

    socket.on("room:leave", () => {
      void runSafely(socket, async () => {
        const { code, snapshot } = await withGames((games) => {
          const code = games.leave(socket.id);
          return {
            code,
            snapshot: code ? games.snapshot(code) : null,
          };
        });
        roomCode = null;
        if (!code) return;
        await socket.leave(code);
        if (snapshot) io.to(code).emit("room:update", snapshot);
      });
    });

    socket.on("disconnect", () => {
      void runSafely(socket, async () => {
        const { code, snapshot } = await withGames((games) => {
          const code = games.disconnect(socket.id);
          return {
            code,
            snapshot: code ? games.snapshot(code) : null,
          };
        });
        if (!code) return;
        if (snapshot) io.to(code).emit("room:update", snapshot);
      });
    });
  });
}

export function useInMemoryGameManager(games: GameManager): GameManagerOperation {
  return async (operation) => operation(games);
}
