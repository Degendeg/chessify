export type PieceColor = "w" | "b";

export interface PlayerProfile {
  username: string;
  avatar: string;
}

export interface Player extends PlayerProfile {
  id: string;
  color: PieceColor;
  connected: boolean;
}

export interface GameOutcome {
  winner: PieceColor | null;
  reason: string;
}

export interface RoomSnapshot {
  code: string;
  status: "waiting" | "playing" | "finished";
  fen: string;
  turn: PieceColor;
  players: { white: Player; black: Player | null };
  revision: number;
  check: boolean;
  lastMove: { from: string; to: string } | null;
  history: string[];
  outcome: GameOutcome | null;
}

export type RoomActionResult =
  | { ok: true; snapshot: RoomSnapshot; token: string; playerId: string }
  | { ok: false; error: string };

export type ActionResult = { ok: true } | { ok: false; error: string };

export interface ClientToServerEvents {
  "room:create": (
    profile: PlayerProfile,
    callback: (result: RoomActionResult) => void,
  ) => void;
  "room:join": (
    input: PlayerProfile & { code: string; token?: string },
    callback: (result: RoomActionResult) => void,
  ) => void;
  "game:move": (
    input: {
      from: string;
      to: string;
      promotion?: string;
      revision: number;
    },
    callback: (result: ActionResult) => void,
  ) => void;
  "game:restart": (callback: (result: ActionResult) => void) => void;
  "room:leave": () => void;
}

export interface ServerToClientEvents {
  "room:update": (snapshot: RoomSnapshot) => void;
  "room:error": (message: string) => void;
}
