import { Chess, type Square } from "chess.js";
import { randomBytes, randomUUID } from "node:crypto";
import type {
  ActionResult,
  GameOutcome,
  Player,
  PlayerProfile,
  PieceColor,
  RoomActionResult,
  RoomSnapshot,
} from "../src/lib/game-types";

interface Seat {
  player: Player;
  token: string;
  socketId: string;
}

interface GameRoom {
  code: string;
  game: Chess;
  white: Seat;
  black: Seat | null;
  revision: number;
  lastMove: { from: string; to: string } | null;
  outcome: GameOutcome | null;
}

interface SerializedGameRoom extends Omit<GameRoom, "game"> {
  pgn: string;
}

interface SerializedGameManager {
  version: 1;
  rooms: SerializedGameRoom[];
  socketRooms: Array<[string, string]>;
}

export class GameManager {
  private readonly rooms = new Map<string, GameRoom>();
  private readonly socketRooms = new Map<string, string>();

  static deserialize(serialized: string | null): GameManager {
    const manager = new GameManager();
    if (!serialized) return manager;

    const state = JSON.parse(serialized) as SerializedGameManager;
    if (
      state.version !== 1 ||
      !Array.isArray(state.rooms) ||
      !Array.isArray(state.socketRooms)
    ) {
      throw new Error("Stored game state has an unsupported format.");
    }

    for (const { pgn, ...room } of state.rooms) {
      const game = new Chess();
      game.loadPgn(pgn);
      manager.rooms.set(room.code, { ...room, game });
    }
    for (const [socketId, code] of state.socketRooms) {
      manager.socketRooms.set(socketId, code);
    }
    return manager;
  }

  serialize(): string {
    const state: SerializedGameManager = {
      version: 1,
      rooms: Array.from(this.rooms.values(), ({ game, ...room }) => ({
        ...room,
        pgn: game.pgn(),
      })),
      socketRooms: Array.from(this.socketRooms.entries()),
    };
    return JSON.stringify(state);
  }

  create(socketId: string, profile: PlayerProfile): RoomActionResult {
    if (this.socketRooms.has(socketId)) {
      return { ok: false, error: "Du är redan ansluten till ett spelrum." };
    }
    const validProfile = this.normalizeProfile(profile);
    if (!validProfile) return { ok: false, error: "Ange ett giltigt namn och en avatar." };
    const code = this.createCode();
    const seat = this.createSeat(validProfile, "w", socketId);
    const room: GameRoom = {
      code,
      game: new Chess(),
      white: seat,
      black: null,
      revision: 0,
      lastMove: null,
      outcome: null,
    };
    this.rooms.set(code, room);
    this.socketRooms.set(socketId, code);
    return this.joinResult(room, seat);
  }

  join(
    socketId: string,
    codeInput: string,
    profile: PlayerProfile,
    token?: string,
  ): RoomActionResult {
    if (typeof codeInput !== "string") {
      return { ok: false, error: "Ange en giltig rumskod." };
    }
    const room = this.rooms.get(codeInput.trim().toUpperCase());
    if (!room) return { ok: false, error: "Rummet kunde inte hittas." };
    const activeRoom = this.socketRooms.get(socketId);
    if (activeRoom && activeRoom !== room.code) {
      return { ok: false, error: "Du är redan ansluten till ett annat spelrum." };
    }

    const existing = [room.white, room.black].find((seat) => seat?.token === token);
    if (existing) {
      if (existing.socketId) this.socketRooms.delete(existing.socketId);
      existing.socketId = socketId;
      existing.player.connected = true;
      this.socketRooms.set(socketId, room.code);
      return this.joinResult(room, existing);
    }

    if (room.black) return { ok: false, error: "Rummet har redan två spelare." };
    if (room.outcome) return { ok: false, error: "Matchen är redan avslutad." };

    const validProfile = this.normalizeProfile(profile);
    if (!validProfile) return { ok: false, error: "Ange ett giltigt namn och en avatar." };
    const seat = this.createSeat(validProfile, "b", socketId);
    room.black = seat;
    this.socketRooms.set(socketId, room.code);
    return this.joinResult(room, seat);
  }

  makeMove(
    socketId: string,
    input: { from: string; to: string; promotion?: string; revision: number },
  ): ActionResult {
    const room = this.roomFor(socketId);
    if (!room) return { ok: false, error: "Du är inte i ett spelrum." };
    if (
      !input ||
      typeof input.from !== "string" ||
      typeof input.to !== "string" ||
      !Number.isInteger(input.revision)
    ) {
      return { ok: false, error: "Ogiltigt drag." };
    }
    const seat = this.seatFor(room, socketId);
    if (!seat) return { ok: false, error: "Spelarplatsen kunde inte hittas." };
    if (!room.black) return { ok: false, error: "Vänta tills en motståndare ansluter." };
    if (room.outcome) return { ok: false, error: "Matchen är redan avslutad." };
    if (input.revision !== room.revision) {
      return { ok: false, error: "Brädet har ändrats. Försök igen." };
    }
    if (room.game.turn() !== seat.player.color) {
      return { ok: false, error: "Det är inte din tur." };
    }

    try {
      const move = room.game.move({
        from: input.from as Square,
        to: input.to as Square,
        promotion: input.promotion ?? "q",
      });
      room.revision += 1;
      room.lastMove = { from: move.from, to: move.to };
      room.outcome = this.getOutcome(room.game);
      return { ok: true };
    } catch {
      return { ok: false, error: "Ogiltigt drag." };
    }
  }

  restart(socketId: string): ActionResult {
    const room = this.roomFor(socketId);
    if (!room || !this.seatFor(room, socketId)) {
      return { ok: false, error: "Du är inte i ett spelrum." };
    }
    if (!room.outcome) return { ok: false, error: "Matchen är inte avslutad." };
    if (!room.white.player.connected || !room.black?.player.connected) {
      return { ok: false, error: "Båda spelarna måste vara anslutna för att starta om." };
    }
    room.game = new Chess();
    room.revision += 1;
    room.lastMove = null;
    room.outcome = null;
    return { ok: true };
  }

  disconnect(socketId: string): string | null {
    const code = this.socketRooms.get(socketId);
    if (!code) return null;
    this.socketRooms.delete(socketId);
    const room = this.rooms.get(code);
    if (!room) return null;
    const seat = this.seatFor(room, socketId);
    if (!seat) return null;
    seat.socketId = "";
    seat.player.connected = false;
    return code;
  }

  leave(socketId: string): string | null {
    const code = this.socketRooms.get(socketId);
    if (!code) return null;
    this.socketRooms.delete(socketId);
    const room = this.rooms.get(code);
    if (!room) return null;
    const seat = this.seatFor(room, socketId);
    if (!seat) return null;
    seat.socketId = "";
    seat.player.connected = false;
    if (!room.black) {
      this.rooms.delete(code);
      return code;
    }
    if (!room.outcome) {
      room.outcome = {
        winner: seat.player.color === "w" ? "b" : "w",
        reason: "Motståndaren lämnade spelet",
      };
    }
    return code;
  }

  snapshot(code: string): RoomSnapshot | null {
    const room = this.rooms.get(code);
    if (!room) return null;
    return {
      code: room.code,
      status: room.outcome ? "finished" : room.black ? "playing" : "waiting",
      fen: room.game.fen(),
      turn: room.game.turn(),
      players: {
        white: { ...room.white.player },
        black: room.black ? { ...room.black.player } : null,
      },
      revision: room.revision,
      check: room.game.isCheck(),
      lastMove: room.lastMove,
      history: room.game.history(),
      outcome: room.outcome,
    };
  }

  private createCode(): string {
    let code = "";
    do {
      code = randomBytes(3).toString("hex").toUpperCase();
    } while (this.rooms.has(code));
    return code;
  }

  private normalizeProfile(profile: PlayerProfile): PlayerProfile | null {
    if (!profile || typeof profile.username !== "string" || typeof profile.avatar !== "string") {
      return null;
    }
    const username = profile.username.trim().slice(0, 24);
    if (!username || !["🙂", "🦊", "🐼", "🐨", "🐸", "🐙"].includes(profile.avatar)) {
      return null;
    }
    return { username, avatar: profile.avatar };
  }

  private createSeat(
    profile: PlayerProfile,
    color: PieceColor,
    socketId: string,
  ): Seat {
    return {
      player: {
        id: randomUUID(),
        username: profile.username.trim().slice(0, 24) || "Spelare",
        avatar: profile.avatar,
        color,
        connected: true,
      },
      token: randomBytes(32).toString("hex"),
      socketId,
    };
  }

  private joinResult(room: GameRoom, seat: Seat): RoomActionResult {
    return {
      ok: true,
      snapshot: this.snapshot(room.code)!,
      token: seat.token,
      playerId: seat.player.id,
    };
  }

  private roomFor(socketId: string): GameRoom | undefined {
    const code = this.socketRooms.get(socketId);
    return code ? this.rooms.get(code) : undefined;
  }

  private seatFor(room: GameRoom, socketId: string): Seat | null {
    return [room.white, room.black].find((seat) => seat?.socketId === socketId) ?? null;
  }

  private getOutcome(game: Chess): GameOutcome | null {
    if (game.isCheckmate()) {
      return {
        winner: game.turn() === "w" ? "b" : "w",
        reason: "Schackmatt",
      };
    }
    if (game.isStalemate()) return { winner: null, reason: "Patt" };
    if (game.isThreefoldRepetition()) {
      return { winner: null, reason: "Tredubbel upprepning" };
    }
    if (game.isInsufficientMaterial()) {
      return { winner: null, reason: "Otillräckligt material" };
    }
    if (game.isDraw()) return { winner: null, reason: "Remi" };
    return null;
  }
}
