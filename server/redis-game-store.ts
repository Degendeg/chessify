import { randomUUID } from "node:crypto";
import { createClient } from "redis";
import { GameManager } from "./game-manager";
import type { GameManagerOperation } from "./socket-io-handlers";

const stateKey = "chessify:game-manager";
const lockKey = "chessify:game-manager:lock";
const lockLeaseMs = 10_000;
const lockWaitMs = 5_000;

const redisUrl = process.env.REDIS_URL;
if (!redisUrl) {
  throw new Error(
    "REDIS_URL is required. Add a Redis database through the Vercel Marketplace and set REDIS_URL.",
  );
}

export const redisPublisher = createClient({ url: redisUrl });
export const redisSubscriber = redisPublisher.duplicate();

redisPublisher.on("error", (error) => {
  console.error("Redis publisher error:", error);
});
redisSubscriber.on("error", (error) => {
  console.error("Redis subscriber error:", error);
});

export const redisReady = Promise.all([
  redisPublisher.connect(),
  redisSubscriber.connect(),
]).then(() => undefined);

const releaseLockScript = `
  if redis.call("GET", KEYS[1]) == ARGV[1] then
    return redis.call("DEL", KEYS[1])
  end
  return 0
`;

const commitStateScript = `
  if redis.call("GET", KEYS[1]) ~= ARGV[1] then
    return 0
  end
  redis.call("SET", KEYS[2], ARGV[2])
  return 1
`;

async function acquireLock(token: string): Promise<void> {
  const deadline = Date.now() + lockWaitMs;
  while (Date.now() < deadline) {
    const result = await redisPublisher.set(lockKey, token, {
      NX: true,
      PX: lockLeaseMs,
    });
    if (result === "OK") return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error("Timed out waiting for the Redis game-state lock.");
}

export const withRedisGameManager: GameManagerOperation = async <T>(
  operation: (games: GameManager) => T,
): Promise<T> => {
  await redisReady;
  const token = randomUUID();
  await acquireLock(token);

  try {
    const games = GameManager.deserialize(await redisPublisher.get(stateKey));
    const result = operation(games);
    const saved = await redisPublisher.eval(commitStateScript, {
      keys: [lockKey, stateKey],
      arguments: [token, games.serialize()],
    });
    if (saved !== 1) {
      throw new Error("Lost the Redis game-state lock before committing.");
    }
    return result;
  } finally {
    await redisPublisher.eval(releaseLockScript, {
      keys: [lockKey],
      arguments: [token],
    });
  }
};
