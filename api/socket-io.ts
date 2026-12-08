import { createServer } from "node:http";
import { createAdapter } from "@socket.io/redis-adapter";
import { Server } from "socket.io";
import type {
  ClientToServerEvents,
  ServerToClientEvents,
} from "../src/lib/game-types";
import { attachGameHandlers } from "../server/socket-io-handlers";
import {
  redisPublisher,
  redisReady,
  redisSubscriber,
  withRedisGameManager,
} from "../server/redis-game-store";

const httpServer = createServer();
const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer);

io.adapter(createAdapter(redisPublisher, redisSubscriber));
io.use((_socket, next) => {
  void redisReady.then(() => next()).catch(next);
});

attachGameHandlers(io, withRedisGameManager);

export default httpServer;
