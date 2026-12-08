import assert from "node:assert/strict";
import test from "node:test";
import { GameManager } from "./game-manager";

const profile = (username: string) => ({ username, avatar: "🙂" });

function requireSuccess<T extends { ok: boolean; error?: string }>(
  result: T,
): asserts result is T & { ok: true } {
  if (!result.ok) throw new Error(result.error);
}

test("isolates games and limits each room to two players", () => {
  const games = new GameManager();
  const firstRoom = games.create("one", profile("Alex"));
  const secondRoom = games.create("two", profile("Sam"));
  requireSuccess(firstRoom);
  requireSuccess(secondRoom);
  assert.notEqual(firstRoom.snapshot.code, secondRoom.snapshot.code);

  const join = games.join("three", firstRoom.snapshot.code, profile("Jo"));
  requireSuccess(join);
  assert.equal(games.snapshot(firstRoom.snapshot.code)?.players.black?.username, "Jo");
  assert.equal(games.snapshot(secondRoom.snapshot.code)?.players.black, null);
  assert.equal(
    games.join("four", firstRoom.snapshot.code, profile("Pat")).ok,
    false,
  );
  assert.equal(games.create("three", profile("Jo")).ok, false);
});

test("validates turns and stale revisions before changing the board", () => {
  const games = new GameManager();
  const white = games.create("white", profile("White"));
  requireSuccess(white);
  const black = games.join("black", white.snapshot.code, profile("Black"));
  requireSuccess(black);

  assert.equal(
    games.makeMove("black", { from: "e7", to: "e5", revision: 0 }).ok,
    false,
  );
  assert.equal(
    games.makeMove("white", { from: "e2", to: "e5", revision: 0 }).ok,
    false,
  );
  assert.equal(
    games.makeMove("white", { from: "e2", to: "e4", revision: 0 }).ok,
    true,
  );
  assert.equal(
    games.makeMove("black", { from: "e7", to: "e5", revision: 0 }).ok,
    false,
  );
  assert.equal(games.snapshot(white.snapshot.code)?.revision, 1);
});

test("reconnects a reserved player seat using its token", () => {
  const games = new GameManager();
  const created = games.create("first-socket", profile("Alex"));
  requireSuccess(created);
  games.disconnect("first-socket");
  assert.equal(games.snapshot(created.snapshot.code)?.players.white.connected, false);

  const reconnect = games.join(
    "returning-socket",
    created.snapshot.code,
    profile("Changed name"),
    created.token,
  );
  requireSuccess(reconnect);
  assert.equal(reconnect.playerId, created.playerId);
  assert.equal(games.snapshot(created.snapshot.code)?.players.white.connected, true);
});

test("treats a deliberate departure as a forfeit and removes waiting rooms", () => {
  const games = new GameManager();
  const waiting = games.create("waiting-player", profile("Waiting"));
  requireSuccess(waiting);
  games.leave("waiting-player");
  assert.equal(games.snapshot(waiting.snapshot.code), null);

  const white = games.create("white", profile("White"));
  requireSuccess(white);
  const black = games.join("black", white.snapshot.code, profile("Black"));
  requireSuccess(black);
  games.leave("white");
  assert.deepEqual(games.snapshot(white.snapshot.code)?.outcome, {
    winner: "b",
    reason: "Motståndaren lämnade spelet",
  });
  assert.equal(games.restart("black").ok, false);
});

test("ends the game with the correct winner after checkmate", () => {
  const games = new GameManager();
  const white = games.create("white", profile("White"));
  requireSuccess(white);
  const black = games.join("black", white.snapshot.code, profile("Black"));
  requireSuccess(black);
  let revision = 0;

  for (const [socket, from, to] of [
    ["white", "f2", "f3"],
    ["black", "e7", "e5"],
    ["white", "g2", "g4"],
    ["black", "d8", "h4"],
  ]) {
    const result = games.makeMove(socket, { from, to, revision });
    assert.equal(result.ok, true);
    revision += 1;
  }

  const snapshot = games.snapshot(white.snapshot.code);
  assert.equal(snapshot?.status, "finished");
  assert.deepEqual(snapshot?.outcome, { winner: "b", reason: "Schackmatt" });
});
