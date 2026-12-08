import { createServer } from "node:http";
import next from "next";
import { Server } from "socket.io";
import { GameManager } from "./server/game-manager";
import {
  attachGameHandlers,
  useInMemoryGameManager,
} from "./server/socket-io-handlers";

const development = process.argv.includes("--dev");
const app = next({ dev: development });
const handle = app.getRequestHandler();
const games = new GameManager();

app.prepare().then(() => {
  const httpServer = createServer((request, response) => handle(request, response));
  const io = new Server(httpServer, {
    path: "/api/socket-io/socket.io",
  });
  attachGameHandlers(io, useInMemoryGameManager(games));

  const port = Number(process.env.PORT ?? 3000);
  httpServer.listen(port, () => {
    console.log(`> Chessify ready on http://localhost:${port}`);
  });
});
