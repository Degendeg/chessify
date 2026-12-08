"use client";

import { Chess, type Square } from "chess.js";
import { io, type Socket } from "socket.io-client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  ClientToServerEvents,
  PlayerProfile,
  RoomSnapshot,
  ServerToClientEvents,
} from "@/lib/game-types";

type GameSocket = Socket<ServerToClientEvents, ClientToServerEvents>;
type SessionInfo = PlayerProfile & {
  code: string;
  token: string;
  playerId: string;
};

const avatars = ["🙂", "🦊", "🐼", "🐨", "🐸", "🐙"];
const files = "abcdefgh";
const pieceSymbols: Record<string, string> = {
  wk: "♔",
  wq: "♕",
  wr: "♖",
  wb: "♗",
  wn: "♘",
  wp: "♙",
  bk: "♚",
  bq: "♛",
  br: "♜",
  bb: "♝",
  bn: "♞",
  bp: "♟",
};
const sessionKey = "chessify-session";

export default function ChessifyApp() {
  const socketRef = useRef<GameSocket | null>(null);
  const dragSourceRef = useRef<Square | null>(null);
  const suppressClickRef = useRef(false);
  const [connected, setConnected] = useState(false);
  const [profile, setProfile] = useState<PlayerProfile>({
    username: "",
    avatar: avatars[0],
  });
  const [roomCode, setRoomCode] = useState("");
  const [snapshot, setSnapshot] = useState<RoomSnapshot | null>(null);
  const [playerId, setPlayerId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [selected, setSelected] = useState<Square | null>(null);
  const [copied, setCopied] = useState(false);
  const [screen, setScreen] = useState<"home" | "game">("home");

  const enterRoom = useCallback((result: {
    ok: boolean;
    error?: string;
    snapshot?: RoomSnapshot;
    token?: string;
    playerId?: string;
  }, sessionProfile: PlayerProfile) => {
    if (!result.ok || !result.snapshot || !result.token || !result.playerId) {
      setError(result.error ?? "Det gick inte att ansluta till spelet.");
      return;
    }
    const session: SessionInfo = {
      ...sessionProfile,
      code: result.snapshot.code,
      token: result.token,
      playerId: result.playerId,
    };
    window.sessionStorage.setItem(sessionKey, JSON.stringify(session));
    setProfile(sessionProfile);
    setPlayerId(result.playerId);
    setSnapshot(result.snapshot);
    setRoomCode(result.snapshot.code);
    setError("");
    setNotice("");
    setScreen("game");
  }, []);

  useEffect(() => {
    const socket: GameSocket = io();
    socketRef.current = socket;
    socket.on("connect", () => {
      setConnected(true);
      setNotice("");
      const saved = window.sessionStorage.getItem(sessionKey);
      if (!saved) return;
      try {
        const session = JSON.parse(saved) as SessionInfo;
        socket.emit(
          "room:join",
          { ...session, code: session.code, token: session.token },
          (result) => {
            if (!result.ok) window.sessionStorage.removeItem(sessionKey);
            enterRoom(result, session);
          },
        );
      } catch {
        window.sessionStorage.removeItem(sessionKey);
        setNotice("Tidigare spelinformation kunde inte läsas.");
      }
    });
    socket.on("disconnect", () => {
      setConnected(false);
      setNotice("Anslutningen bröts. Försöker återansluta …");
    });
    socket.on("room:update", (room) => {
      setSnapshot(room);
      setScreen("game");
      setSelected(null);
    });
    socket.on("room:error", setError);
    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [enterRoom]);

  const createGame = () => {
    if (!profile.username.trim()) {
      setError("Skriv in ett användarnamn först.");
      return;
    }
    if (!connected || !socketRef.current) {
      setError("Anslutningen är inte klar ännu.");
      return;
    }
    setError("");
    socketRef.current.emit("room:create", profile, (result) =>
      enterRoom(result, profile),
    );
  };

  const joinGame = () => {
    if (!profile.username.trim()) {
      setError("Skriv in ett användarnamn först.");
      return;
    }
    if (!roomCode.trim()) {
      setError("Fyll i rumskoden.");
      return;
    }
    if (!connected || !socketRef.current) {
      setError("Anslutningen är inte klar ännu.");
      return;
    }
    setError("");
    let token: string | undefined;
    try {
      const saved = window.sessionStorage.getItem(sessionKey);
      if (saved) {
        const session = JSON.parse(saved) as SessionInfo;
        if (session.code === roomCode.trim().toUpperCase()) token = session.token;
      }
    } catch {
      window.sessionStorage.removeItem(sessionKey);
    }
    socketRef.current.emit(
      "room:join",
      { ...profile, code: roomCode, token },
      (result) => enterRoom(result, profile),
    );
  };

  const leaveGame = () => {
    socketRef.current?.emit("room:leave");
    window.sessionStorage.removeItem(sessionKey);
    setSnapshot(null);
    setPlayerId("");
    setSelected(null);
    setScreen("home");
    setNotice("");
  };

  const boardGame = useMemo(
    () => (snapshot ? new Chess(snapshot.fen) : null),
    [snapshot],
  );
  const legalTargets = useMemo(() => {
    if (!boardGame || !selected) return new Set<string>();
    return new Set(
      boardGame.moves({ square: selected, verbose: true }).map((move) => move.to),
    );
  }, [boardGame, selected]);

  const movePiece = (from: Square, to: Square) => {
    if (!snapshot || !boardGame || snapshot.status !== "playing") return;
    const me = [snapshot.players.white, snapshot.players.black].find(
      (player) => player?.id === playerId,
    );
    if (!me || !me.connected || snapshot.turn !== me.color) return;
    const isLegalMove = boardGame
      .moves({ square: from, verbose: true })
      .some((move) => move.to === to);
    if (!isLegalMove) {
      setSelected(from);
      return;
    }

    socketRef.current?.emit(
      "game:move",
      { from, to, promotion: "q", revision: snapshot.revision },
      (result) => {
        if (!result.ok) setError(result.error);
      },
    );
    setSelected(null);
    setError("");
  };

  const playSquare = (square: Square) => {
    if (!snapshot || !boardGame || snapshot.status !== "playing") return;
    const me = [snapshot.players.white, snapshot.players.black].find(
      (player) => player?.id === playerId,
    );
    if (!me || !me.connected || snapshot.turn !== me.color) return;
    if (selected && legalTargets.has(square)) {
      movePiece(selected, square);
      return;
    }
    const piece = boardGame.get(square);
    if (piece?.color === me.color) setSelected(square);
    else setSelected(null);
  };

  const copyCode = async () => {
    if (!snapshot) return;
    try {
      await navigator.clipboard.writeText(snapshot.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setError("Kunde inte kopiera rumskoden.");
    }
  };

  const restartGame = () => {
    socketRef.current?.emit("game:restart", (result) => {
      if (!result.ok) setError(result.error);
      else setError("");
    });
  };

  const isMineTurn = snapshot
    ? [snapshot.players.white, snapshot.players.black].some(
        (player) => player?.id === playerId && player.color === snapshot.turn,
      )
    : false;
  const opponent =
    snapshot &&
    [snapshot.players.white, snapshot.players.black].find(
      (player) => player?.id !== playerId,
    );
  const statusText = !snapshot
    ? ""
    : snapshot.status === "waiting"
      ? "Väntar på en motståndare"
      : snapshot.status === "finished"
        ? snapshot.outcome?.winner
          ? `${snapshot.outcome.winner === "w" ? snapshot.players.white.username : snapshot.players.black?.username} vann · ${snapshot.outcome.reason}`
          : `Remi · ${snapshot.outcome?.reason}`
        : snapshot.check
          ? "Schack"
          : isMineTurn
            ? "Din tur"
            : "Motståndarens tur";

  if (screen === "game" && snapshot && boardGame) {
    const me = [snapshot.players.white, snapshot.players.black].find(
      (player) => player?.id === playerId,
    );
    const isBlackPerspective = me?.color === "b";
    const topPlayer = isBlackPerspective
      ? snapshot.players.white
      : snapshot.players.black;
    const bottomPlayer = isBlackPerspective
      ? snapshot.players.black
      : snapshot.players.white;
    return (
      <main className="min-h-screen px-5 pb-10 pt-5 sm:px-8">
        <div className="mx-auto max-w-6xl">
          <header className="flex items-center justify-between border-b border-[#e6e6e1] pb-4">
            <span className="text-xl font-semibold tracking-tight" aria-label="chessify">
              chessify<span className="text-[#82927e]">.</span>
            </span>
            <button className="text-sm text-[#73756f] hover:text-[#242522]" onClick={leaveGame}>
              Lämna spelet
            </button>
          </header>

          <section className="grid gap-8 pt-7 lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-16 lg:pt-12">
            <div className="mx-auto w-full max-w-[620px]">
              <div className="mb-3 flex items-center justify-between">
                <PlayerCard player={topPlayer} active={topPlayer?.color === snapshot.turn && snapshot.status === "playing"} />
                <span className="text-xs text-[#8b8c85]">{topPlayer?.color === "w" ? "VIT" : "SVART"}</span>
              </div>
              <div className="mb-3 flex min-h-6 items-center justify-center">
                <span
                  className={`rounded-full px-3 py-1 text-xs ${
                    snapshot.check && snapshot.status === "playing"
                      ? "bg-[#f3e5e1] text-[#9b5146]"
                      : "bg-[#eeefeb] text-[#5f625b]"
                  }`}
                >
                  {statusText}
                </span>
              </div>
              <div className="board-grid" role="grid" aria-label="Schackbräde">
                {(isBlackPerspective
                  ? [...boardGame.board()].reverse()
                  : boardGame.board()
                ).flatMap((row, rowIndex) =>
                  (isBlackPerspective ? [...row].reverse() : row).map((piece, columnIndex) => {
                    const actualRowIndex = isBlackPerspective ? 7 - rowIndex : rowIndex;
                    const actualColumnIndex = isBlackPerspective ? 7 - columnIndex : columnIndex;
                    const square = `${files[actualColumnIndex]}${isBlackPerspective ? rowIndex + 1 : 8 - rowIndex}` as Square;
                    const isLight = (actualRowIndex + actualColumnIndex) % 2 === 0;
                    const isSelected = selected === square;
                    const isLastMove =
                      snapshot.lastMove?.from === square ||
                      snapshot.lastMove?.to === square;
                    const isCheckedKing =
                      piece?.type === "k" &&
                      piece.color === snapshot.turn &&
                      snapshot.check;
                    return (
                      <button
                        key={square}
                        role="gridcell"
                        aria-label={`${square}${piece ? ` ${piece.color === "w" ? "vit" : "svart"} pjäs` : ""}`}
                        className={`board-square ${isLight ? "square-light" : "square-dark"} ${
                          isSelected ? "square-selected" : ""
                        } ${isLastMove ? "square-last-move" : ""} ${
                          isCheckedKing ? "square-check" : ""
                        }`}
                        onPointerDown={() => {
                          dragSourceRef.current = null;
                          suppressClickRef.current = false;
                          if (piece?.color === me?.color) {
                            dragSourceRef.current = square;
                            setSelected(square);
                          }
                        }}
                        data-square={square}
                        onPointerUp={(event) => {
                          const from = dragSourceRef.current;
                          dragSourceRef.current = null;
                          const target = document
                            .elementFromPoint(event.clientX, event.clientY)
                            ?.closest<HTMLElement>("[data-square]")
                            ?.dataset.square;
                          if (
                            from &&
                            target &&
                            files.includes(target[0]) &&
                            "12345678".includes(target[1]) &&
                            from !== target
                          ) {
                            suppressClickRef.current = true;
                            movePiece(from, target as Square);
                          }
                        }}
                        onPointerCancel={() => {
                          dragSourceRef.current = null;
                        }}
                        onClick={() => {
                          if (suppressClickRef.current) {
                            suppressClickRef.current = false;
                            return;
                          }
                          playSquare(square);
                        }}
                      >
                        {piece && (
                          <span className={`chess-piece ${piece.color === "w" ? "piece-white" : "piece-black"}`}>
                            {pieceSymbols[`${piece.color}${piece.type}`]}
                          </span>
                        )}
                        {legalTargets.has(square) && (
                          <span className={piece ? "legal-capture" : "legal-dot"} />
                        )}
                        {columnIndex === 0 && (
                          <span className={`coordinate coordinate-rank ${isLight ? "text-[#aaa99f]" : "text-[#f8f8f3]"}`}>
                            {square[1]}
                          </span>
                        )}
                        {rowIndex === 7 && (
                          <span className={`coordinate coordinate-file ${isLight ? "text-[#aaa99f]" : "text-[#f8f8f3]"}`}>
                            {files[actualColumnIndex]}
                          </span>
                        )}
                      </button>
                    );
                  }),
                )}
              </div>
              <div className="mt-3 flex items-center justify-between">
                <PlayerCard player={bottomPlayer} active={bottomPlayer?.color === snapshot.turn && snapshot.status === "playing"} />
                <span className="text-xs text-[#8b8c85]">{bottomPlayer?.color === "b" ? "SVART" : "VIT"}</span>
              </div>
            </div>

            <aside className="flex flex-col gap-5 lg:pt-2">
              {snapshot.status === "waiting" ? (
                <div className="rounded-xl border border-[#e6e6e1] bg-white p-5">
                  <p className="text-sm font-medium">Ditt rum är redo</p>
                  <p className="mt-1 text-sm leading-6 text-[#777971]">
                    Dela koden så kan din motståndare ansluta.
                  </p>
                  <button
                    className="mt-4 flex w-full items-center justify-between rounded-lg border border-[#e6e6e1] px-4 py-3 text-left"
                    onClick={copyCode}
                  >
                    <span className="font-mono text-lg tracking-[0.18em]">{snapshot.code}</span>
                    <span className="text-xs text-[#73756f]">{copied ? "Kopierad" : "Kopiera"}</span>
                  </button>
                </div>
              ) : (
                <div className="rounded-xl border border-[#e6e6e1] bg-white p-5">
                  <p className="text-xs uppercase tracking-[0.12em] text-[#85867f]">Matchstatus</p>
                  <p className="mt-2 text-base font-medium">{statusText}</p>
                  {snapshot.status === "finished" && (
                    <>
                      <button
                        className="subtle-button mt-4 w-full"
                        disabled={!snapshot.players.white.connected || !snapshot.players.black?.connected}
                        onClick={restartGame}
                      >
                        Spela igen
                      </button>
                      {(!snapshot.players.white.connected || !snapshot.players.black?.connected) && (
                        <p className="mt-2 text-xs text-[#85867f]">
                          Båda spelarna behöver vara anslutna för att starta om.
                        </p>
                      )}
                    </>
                  )}
                  {snapshot.status === "playing" && opponent && !opponent.connected && (
                    <p className="mt-3 text-sm text-[#9b5146]">
                      Motståndaren tappade anslutningen. Väntar på återanslutning.
                    </p>
                  )}
                </div>
              )}

              <div className="rounded-xl border border-[#e6e6e1] bg-white p-5">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium">Partidetaljer</p>
                  <span className="font-mono text-xs text-[#8b8c85]">{snapshot.code}</span>
                </div>
                <div className="mt-4 space-y-3">
                  <PlayerRow player={snapshot.players.white} />
                  <PlayerRow player={snapshot.players.black} />
                </div>
              </div>

              <div className="rounded-xl border border-[#e6e6e1] bg-white p-5">
                <p className="text-sm font-medium">Senaste drag</p>
                <p className="mt-3 text-sm leading-6 text-[#777971]">
                  {snapshot.history.length
                    ? snapshot.history.slice(-8).join("  ·  ")
                    : "Partin har inte börjat ännu."}
                </p>
              </div>
              {!connected && (
                <p className="text-center text-xs text-[#9b5146]">
                  Anslutningen bröts · återansluter automatiskt
                </p>
              )}
              {error && <p className="text-sm text-[#9b5146]">{error}</p>}
              {me && <p className="text-center text-xs text-[#a0a198]">Du spelar {me.color === "w" ? "vit" : "svart"}</p>}
            </aside>
          </section>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen px-5 pb-12 pt-6 sm:px-8">
      <div className="mx-auto max-w-5xl">
        <header className="flex items-center justify-between border-b border-[#e6e6e1] pb-4">
          <a className="text-xl font-semibold tracking-tight" href="/">
            chessify<span className="text-[#82927e]">.</span>
          </a>
          <span className="flex items-center gap-2 text-xs text-[#85867f]">
            <span className={`h-1.5 w-1.5 rounded-full ${connected ? "bg-[#83977e]" : "bg-[#c6a18d]"}`} />
            {connected ? "Online" : "Ansluter"}
          </span>
        </header>

        <section className="mx-auto grid max-w-4xl gap-12 py-12 sm:py-20 lg:grid-cols-[1fr_0.85fr] lg:items-start lg:gap-20">
          <div>
            <p className="mb-5 text-xs uppercase tracking-[0.18em] text-[#81837b]">En lugnare schackstund</p>
            <h1 className="max-w-md text-4xl font-medium leading-[1.13] tracking-[-0.045em] sm:text-5xl">
              Schack, utan<br className="hidden sm:block" /> allt runtomkring.
            </h1>
            <p className="mt-5 max-w-sm text-base leading-7 text-[#777971]">
              Skapa ett rum, bjud in någon och låt spelet tala.
            </p>
            <div className="mt-10 flex items-center gap-3 text-[#7d8c78]" aria-hidden="true">
              <span className="text-4xl">♘</span>
              <span className="h-px w-12 bg-[#dfe2da]" />
              <span className="text-3xl">♙</span>
              <span className="ml-1 text-xs text-[#999a93]">64 rutor. Två spelare.</span>
            </div>
          </div>

          <div className="rounded-2xl border border-[#e6e6e1] bg-white p-6 sm:p-8">
            <h2 className="text-lg font-medium">Börja spela</h2>
            <p className="mt-1 text-sm text-[#85867f]">Välj namn och en liten spelkompis.</p>

            <label className="mt-6 block text-xs font-medium text-[#686a63]" htmlFor="username">
              Ditt namn
            </label>
            <input
              id="username"
              maxLength={24}
              className="mt-2 w-full rounded-lg border border-[#e6e6e1] bg-[#fdfdfc] px-3.5 py-3 text-sm outline-none transition focus:border-[#aab5a5]"
              placeholder="Till exempel Alex"
              value={profile.username}
              onChange={(event) => setProfile({ ...profile, username: event.target.value })}
              onKeyDown={(event) => {
                if (event.key === "Enter") createGame();
              }}
            />

            <p className="mb-2 mt-5 text-xs font-medium text-[#686a63]">Välj avatar</p>
            <div className="flex gap-2">
              {avatars.map((avatar) => (
                <button
                  key={avatar}
                  aria-label={`Välj avatar ${avatar}`}
                  aria-pressed={profile.avatar === avatar}
                  className={`flex h-10 w-10 items-center justify-center rounded-full border text-lg ${
                    profile.avatar === avatar
                      ? "border-[#9ead98] bg-[#f1f4ef]"
                      : "border-transparent bg-[#f7f7f5] hover:border-[#e6e6e1]"
                  }`}
                  onClick={() => setProfile({ ...profile, avatar })}
                >
                  {avatar}
                </button>
              ))}
            </div>

            <button className="primary-button mt-7 w-full" onClick={createGame}>
              Skapa nytt spel <span aria-hidden="true">→</span>
            </button>

            <div className="my-5 flex items-center gap-3 text-[11px] text-[#a0a198]">
              <span className="h-px flex-1 bg-[#ecece8]" />
              ELLER GÅ MED I ETT SPEL
              <span className="h-px flex-1 bg-[#ecece8]" />
            </div>
            <div className="flex gap-2">
              <input
                aria-label="Rumskod"
                maxLength={6}
                className="min-w-0 flex-1 rounded-lg border border-[#e6e6e1] bg-[#fdfdfc] px-3.5 py-3 font-mono text-sm uppercase tracking-[0.12em] outline-none focus:border-[#aab5a5]"
                placeholder="RUMSKOD"
                value={roomCode}
                onChange={(event) => setRoomCode(event.target.value.toUpperCase())}
                onKeyDown={(event) => {
                  if (event.key === "Enter") joinGame();
                }}
              />
              <button className="secondary-button" onClick={joinGame}>Gå med</button>
            </div>
            {(error || notice) && (
              <p className="mt-4 text-sm text-[#9b5146]" role="alert">{error || notice}</p>
            )}
          </div>
        </section>

        <footer className="border-t border-[#e6e6e1] pt-4 text-center text-xs text-[#9a9b94]">
          Chessify · Schack i sin enklaste form
        </footer>
      </div>
    </main>
  );
}

function PlayerCard({
  player,
  active,
}: {
  player: RoomSnapshot["players"]["white"] | RoomSnapshot["players"]["black"];
  active: boolean;
}) {
  if (!player) {
    return (
      <div className="flex items-center gap-2.5 text-sm text-[#92938c]">
        <span className="flex h-8 w-8 items-center justify-center rounded-full border border-dashed border-[#d9d9d3]">·</span>
        Väntar på spelare
      </div>
    );
  }
  return (
    <div className="flex items-center gap-2.5">
      <span className={`flex h-9 w-9 items-center justify-center rounded-full border bg-white text-lg ${active ? "border-[#9ead98]" : "border-[#e6e6e1]"}`}>
        {player.avatar}
      </span>
      <span>
        <span className="block text-sm font-medium">{player.username}</span>
        <span className="block text-[11px] text-[#8b8c85]">
          {player.connected ? (active ? "Spelar nu" : "Ansluten") : "Frånkopplad"}
        </span>
      </span>
    </div>
  );
}

function PlayerRow({ player }: { player: RoomSnapshot["players"]["white"] | RoomSnapshot["players"]["black"] }) {
  if (!player) {
    return <p className="text-sm text-[#92938c]">Svart · väntar på spelare</p>;
  }
  return (
    <div className="flex items-center justify-between text-sm">
      <span className="flex items-center gap-2">
        <span>{player.avatar}</span>
        <span>{player.username}</span>
      </span>
      <span className="text-xs text-[#8b8c85]">
        {player.color === "w" ? "Vit" : "Svart"}{player.connected ? "" : " · offline"}
      </span>
    </div>
  );
}
