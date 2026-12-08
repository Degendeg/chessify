import { createServer } from "node:http";
import next from "next";
import { Server } from "socket.io";
import { GameManager } from "./server/game-manager";
import type {
  ClientToServerEvents,
  ServerToClientEvents,
} from "./src/lib/game-types";

const development = process.argv.includes("--dev");
const app = next({ dev: development });
const handle = app.getRequestHandler();
const games = new GameManager();

app.prepare().then(() => {
  const httpServer = createServer((request, response) => handle(request, response));
  const allowedOrigins = (
    process.env.SOCKET_CORS_ORIGINS ??
    "http://localhost:3000,http://localhost:3100"
  )
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
    cors: { origin: allowedOrigins },
  });

  io.on("connection", (socket) => {
    socket.on("room:create", (profile, callback) => {
      const result = games.create(socket.id, profile);
      if (result.ok) {
        socket.join(result.snapshot.code);
        callback(result);
        io.to(result.snapshot.code).emit(
          "room:update",
          games.snapshot(result.snapshot.code)!,
        );
      } else {
        callback(result);
      }
    });

    socket.on("room:join", (input, callback) => {
      const result = games.join(socket.id, input.code, input, input.token);
      if (result.ok) {
        socket.join(result.snapshot.code);
        callback(result);
        io.to(result.snapshot.code).emit(
          "room:update",
          games.snapshot(result.snapshot.code)!,
        );
      } else {
        callback(result);
      }
    });

    socket.on("game:move", (input, callback) => {
      const result = games.makeMove(socket.id, input);
      callback(result);
      if (result.ok) {
        const roomCode = [...socket.rooms].find((room) => room !== socket.id);
        const snapshot = roomCode ? games.snapshot(roomCode) : null;
        if (snapshot) io.to(snapshot.code).emit("room:update", snapshot);
      }
    });

    socket.on("game:restart", (callback) => {
      const result = games.restart(socket.id);
      callback(result);
      if (result.ok) {
        const roomCode = [...socket.rooms].find((room) => room !== socket.id);
        if (roomCode) {
          io.to(roomCode).emit("room:update", games.snapshot(roomCode)!);
        }
      }
    });

    socket.on("room:leave", () => {
      const code = games.leave(socket.id);
      if (code) {
        socket.leave(code);
        const snapshot = games.snapshot(code);
        if (snapshot) io.to(code).emit("room:update", snapshot);
      }
    });

    socket.on("disconnect", () => {
      const code = games.disconnect(socket.id);
      if (code) io.to(code).emit("room:update", games.snapshot(code)!);
    });
  });

  const port = Number(process.env.PORT ?? 3000);
  httpServer.listen(port, () => {
    console.log(`> Chessify ready on http://localhost:${port}`);
  });
});
