"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { getJson, postJson } from "@/lib/client/api";
import { loadArea } from "@/lib/client/identity";
import { useC4Socket } from "@/lib/client/useC4Socket";
import type { C4RoomView } from "@/lib/engine/c4Rooms";
import type { C4Cell } from "@/types/domain";

// Fallback only, while the socket is down (or in local `next dev`, which has
// no custom server/socket at all) -- the live state itself arrives directly
// over the WebSocket (see useC4Socket.ts), not as a wake-up signal that
// triggers a separate fetch.
const POLL_MS = 3000;

export default function Connect4Client({ gameId }: { gameId: string }) {
  const router = useRouter();
  const [view, setView] = useState<C4RoomView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [moving, setMoving] = useState(false);
  const [debug] = useState(() => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("debug") === "1");
  // Drawn locally the instant you click a column, before the server round-trip
  // resolves, so the disc appears (and animates) without waiting on the network.
  // Cleared only once a server state whose version has moved past the move
  // we sent arrives -- not just when the send request finishes -- so it never
  // flickers back to empty while the real confirmation is still in flight.
  const [optimisticMove, setOptimisticMove] = useState<{ row: number; col: number } | null>(null);
  const pendingMoveVersionRef = useRef<number | null>(null);
  const pendingMoveIdRef = useRef<string | null>(null);

  const applyView = useCallback((next: C4RoomView) => {
    setView((prev) => {
      if (prev && next.version < prev.version) return prev; // stale/out-of-order -- ignore
      return next;
    });
    if (pendingMoveVersionRef.current !== null && next.version > pendingMoveVersionRef.current) {
      pendingMoveVersionRef.current = null;
      pendingMoveIdRef.current = null;
      setOptimisticMove(null);
      setMoving(false);
    }
  }, []);

  const poll = useCallback(async () => {
    try {
      const res = await getJson<{ view: C4RoomView }>(`/api/connect4/${gameId}`);
      applyView(res.view);
    } catch {
      // transient network hiccup; next poll will retry
    }
  }, [gameId, applyView]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional: fetch on mount in case the socket is slow to open
    poll();
  }, [poll]);

  const handleMoveRejected = useCallback((moveId: string, reason: string) => {
    if (pendingMoveIdRef.current !== moveId) return; // already resolved/superseded
    pendingMoveVersionRef.current = null;
    pendingMoveIdRef.current = null;
    setOptimisticMove(null);
    setMoving(false);
    setError(reason === "not_your_turn" ? "Not your turn" : reason === "column_full" ? "That column is full" : "Couldn't make that move");
  }, []);

  const { connected, sendMove, debugStats } = useC4Socket(gameId, applyView, handleMoveRejected, debug);

  useEffect(() => {
    // Poll every 3s only while the socket is down -- it's a backstop here,
    // not the primary sync path, which is the socket itself.
    if (connected) return;
    const id = setInterval(poll, POLL_MS);
    return () => clearInterval(id);
  }, [connected, poll]);

  const displayBoard = useMemo(() => {
    if (!view) return null;
    if (!optimisticMove) return view.board;
    if (view.board[optimisticMove.row][optimisticMove.col] !== 0) return view.board; // server already caught up
    const copy = view.board.map((r) => r.slice());
    copy[optimisticMove.row][optimisticMove.col] = view.yourSlot ?? 0;
    return copy;
  }, [view, optimisticMove]);

  async function handleDrop(col: number) {
    if (moving || !view || !view.yourSlot) return;
    let dropRow = -1;
    for (let row = view.board.length - 1; row >= 0; row--) {
      if (view.board[row][col] === 0) {
        dropRow = row;
        break;
      }
    }
    if (dropRow === -1) return; // column full, nothing to animate

    const moveId = crypto.randomUUID();
    setMoving(true);
    setError(null);
    setOptimisticMove({ row: dropRow, col });
    pendingMoveVersionRef.current = view.version;
    pendingMoveIdRef.current = moveId;

    const sentOverSocket = sendMove(col, moveId);
    if (!sentOverSocket) {
      try {
        const res = await postJson<{ view?: C4RoomView }>(`/api/connect4/${gameId}/move`, { col, moveId });
        if (res.view) applyView(res.view);
      } catch (err) {
        pendingMoveVersionRef.current = null;
        pendingMoveIdRef.current = null;
        setOptimisticMove(null);
        setMoving(false);
        setError(err instanceof Error ? err.message : "Couldn't make that move");
      }
    }
  }

  async function handleEndGame() {
    try {
      await postJson(`/api/connect4/${gameId}/end`, {});
    } catch {
      // best-effort -- still leave even if the request fails
    }
    router.push("/games");
  }

  async function handlePlayAgain() {
    const area = loadArea();
    if (!area) {
      router.push("/");
      return;
    }
    try {
      const result = await postJson<{ gameId: string }>("/api/connect4/enter", { area });
      router.push(`/c4/${result.gameId}`);
    } catch {
      router.push("/games");
    }
  }

  if (!view || !displayBoard) {
    return (
      <main className="c4-page c4-body flex-1 flex items-center justify-center text-[#9ca3b8]">Loading…</main>
    );
  }

  const yourTurn = view.yourSlot !== null && view.status === "active" && view.turnSlot === view.yourSlot;
  const youWon = (view.status === "won" || view.status === "abandoned") && view.winnerSlot === view.yourSlot;
  const youLost = (view.status === "won" || view.status === "abandoned") && view.winnerSlot !== null && view.winnerSlot !== view.yourSlot;

  const you = view.players.find((p) => p.slot === view.yourSlot) ?? null;
  const opponent = view.players.find((p) => p.slot !== view.yourSlot) ?? null;
  const disconnectSeconds =
    view.status === "active" && opponent?.disconnectedForMs != null
      ? Math.max(0, Math.ceil((view.disconnectGraceMs - opponent.disconnectedForMs) / 1000))
      : null;

  const bgVariant = statusVariant(view, yourTurn, youWon, youLost);
  const bgAccent = ACCENT[bgVariant];

  return (
    <main className="c4-page c4-body flex-1 flex flex-col items-center px-4 py-8 gap-5 relative z-0 overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-colors duration-700 ease-out"
        style={{ backgroundColor: bgAccent, opacity: 0.07, zIndex: -1 }}
      />
      {debug && (
        <div className="fixed top-2 left-2 z-50 rounded-lg bg-black/80 text-[11px] text-white font-mono px-3 py-2 leading-tight space-y-0.5">
          <div>socket: {connected ? "open" : "down (polling)"}</div>
          <div>server: {view.serverMs}ms</div>
          <div>
            ping: {debugStats.pingMedianMs ?? "–"}ms (p95 {debugStats.pingP95Ms ?? "–"}ms)
          </div>
          <div>
            move→opponent: {debugStats.moveToOpponentMedianMs ?? "–"}ms (p95 {debugStats.moveToOpponentP95Ms ?? "–"}ms)
          </div>
        </div>
      )}
      <header className="w-full max-w-sm flex items-center justify-center gap-3">
        <div className="c4-logo-mark" aria-hidden="true">
          <span className="c4-logo-dot-a" />
          <span className="c4-logo-dot-b" />
          <span className="c4-logo-dot-b" />
          <span className="c4-logo-dot-a" />
        </div>
        <h1 className="c4-display">Connect 4</h1>
      </header>

      <div className="w-full max-w-sm grid grid-cols-[1fr_auto_1fr] items-center gap-3">
        {you && <PlayerCapsule nickname={you.nickname} slot={you.slot} isYou online={you.online} align="left" subtitle={subtitleFor(view, true, youWon, youLost, yourTurn)} />}

        <span className="c4-label-sm text-[#9ca3b8] px-1">vs</span>

        {opponent ? (
          <PlayerCapsule
            nickname={opponent.nickname}
            slot={opponent.slot}
            isYou={false}
            online={opponent.online}
            align="right"
            subtitle={subtitleFor(
              view,
              false,
              view.winnerSlot === opponent.slot,
              view.winnerSlot !== null && view.winnerSlot !== opponent.slot,
              view.status === "active" && view.turnSlot === opponent.slot,
            )}
          />
        ) : (
          <div className="c4-card-muted rounded-[20px] px-4 py-5 text-right">
            <p className="c4-label-sm text-[#9ca3b8]">Looking for an opponent nearby…</p>
          </div>
        )}
      </div>

      {disconnectSeconds !== null && (
        <span className="c4-badge-amber inline-flex items-center gap-2 px-4 py-1.5 rounded-full">
          <span className="c4-label-lg">Opponent disconnected — match ends in {disconnectSeconds}s if they don&apos;t come back.</span>
        </span>
      )}

      <StatusStrip view={view} yourTurn={yourTurn} youWon={youWon} youLost={youLost} />

      <Board
        board={displayBoard}
        lastMove={optimisticMove ?? view.lastMove}
        winningLine={view.status === "won" ? view.winningLine : null}
        onDrop={handleDrop}
        disabled={moving || !yourTurn}
      />

      {error && <p className="text-[#fb7185] text-sm">{error}</p>}

      <div className="flex flex-wrap items-center justify-center gap-3 mt-1">
        {(view.status === "won" || view.status === "draw" || view.status === "abandoned") && (
          <button
            onClick={handlePlayAgain}
            className="c4-primary-btn inline-flex items-center justify-center gap-2 h-12 px-6 rounded-full c4-label-lg shadow-lg active:scale-95 transition-transform"
          >
            <ReplayIcon />
            Play again
          </button>
        )}

        <button
          onClick={handleEndGame}
          className="c4-surface-high inline-flex items-center justify-center h-12 px-6 rounded-full c4-label-lg text-[#f3f4f8] active:scale-95 transition-transform"
        >
          End game
        </button>
      </div>
    </main>
  );
}

function subtitleFor(view: C4RoomView, isYou: boolean, won: boolean, lost: boolean, isThisSlotsTurn: boolean): string {
  if (view.status === "waiting") return "Waiting for an opponent…";
  if (view.status === "won") return won ? "Winner" : lost ? "Lost" : "Game over";
  if (view.status === "draw") return "Draw";
  if (view.status === "abandoned") {
    if (view.winnerSlot === null) return "Match ended";
    return won ? "Won by forfeit" : "Left match";
  }
  if (isThisSlotsTurn) return isYou ? "Your turn" : "Their turn";
  return "Waiting";
}

function PlayerCapsule({
  nickname,
  slot,
  isYou,
  online,
  align,
  subtitle,
}: {
  nickname: string;
  slot: 1 | 2;
  isYou: boolean;
  online: boolean;
  align: "left" | "right";
  subtitle: string;
}) {
  const avatar = (
    <div className={`w-9 h-9 rounded-full c4-disc ${slot === 1 ? "c4-disc-p1" : "c4-disc-p2"} shrink-0`} aria-hidden="true" />
  );
  const text = (
    <div className={`flex flex-col min-w-0 ${align === "right" ? "items-end" : ""}`}>
      <div className="flex items-center gap-2">
        {align === "right" && <span className={`w-2 h-2 rounded-full shrink-0 ${online ? "c4-dot-online" : "c4-dot-offline"}`} />}
        <span className="c4-title text-[#f3f4f8] truncate">{isYou ? "You" : nickname}</span>
        {align === "left" && <span className={`w-2 h-2 rounded-full shrink-0 ${online ? "c4-dot-online" : "c4-dot-offline"}`} />}
      </div>
      <span className="c4-label-sm text-[#9ca3b8]">{subtitle}</span>
    </div>
  );

  return (
    <div
      className={`rounded-[20px] px-4 py-3 flex items-center gap-3 ${isYou ? "c4-card" : "c4-card-muted"} ${
        align === "right" ? "justify-end" : ""
      }`}
    >
      {align === "left" ? (
        <>
          {avatar}
          {text}
        </>
      ) : (
        <>
          {text}
          {avatar}
        </>
      )}
    </div>
  );
}

type StatusVariant = "p1" | "p2" | "win" | "loss" | "neutral" | "muted";

const ACCENT: Record<StatusVariant, string> = {
  p1: "#ff7a59",
  p2: "#5cb8ff",
  win: "#34d399",
  loss: "#fb7185",
  neutral: "#f3f4f8",
  muted: "#9ca3b8",
};

/**
 * Same variant a given view/outcome maps to everywhere it's shown (the
 * status strip's accent stripe, and the whole-page background tint below) --
 * one place deciding "whose turn/whose win does this look like", so the two
 * never drift apart.
 */
function statusVariant(view: C4RoomView, yourTurn: boolean, youWon: boolean, youLost: boolean): StatusVariant {
  if (view.status === "waiting") return "muted";
  if (view.status === "won") return youWon ? "win" : youLost ? "loss" : "neutral";
  if (view.status === "draw") return "neutral";
  if (view.status === "abandoned") {
    if (youWon) return "win";
    if (youLost) return "loss";
    return "neutral";
  }
  if (view.yourSlot === null) return "muted";
  return view.turnSlot === 1 ? "p1" : "p2";
}

function StatusStrip({
  view,
  yourTurn,
  youWon,
  youLost,
}: {
  view: C4RoomView;
  yourTurn: boolean;
  youWon: boolean;
  youLost: boolean;
}) {
  const variant = statusVariant(view, yourTurn, youWon, youLost);
  let text: string;
  let badge: string;
  let icon: React.ReactNode;

  if (view.status === "waiting") {
    text = "Waiting for another player nearby…";
    badge = "···";
    icon = <HourglassIcon />;
  } else if (view.status === "won") {
    badge = youWon ? "WIN" : youLost ? "LOSS" : "—";
    text = youWon ? "You won!" : youLost ? "You lost" : "Game over";
    icon = youWon ? <TrophyIcon /> : youLost ? <XIcon /> : <FlagIcon />;
  } else if (view.status === "draw") {
    badge = "=";
    text = "It's a draw";
    icon = <FlagIcon />;
  } else if (view.status === "abandoned") {
    if (youWon) {
      badge = "WIN";
      text = "Opponent left — you win!";
      icon = <TrophyIcon />;
    } else if (youLost) {
      badge = "LOSS";
      text = "You were disconnected too long — match ended";
      icon = <XIcon />;
    } else {
      badge = "—";
      text = "Match ended — both players disconnected";
      icon = <FlagIcon />;
    }
  } else if (view.yourSlot === null) {
    badge = "···";
    text = "Watching this game";
    icon = <HourglassIcon />;
  } else {
    badge = `P${view.turnSlot}`;
    text = yourTurn ? "Your turn — pick a column" : "Opponent's turn";
    icon = yourTurn ? <DotIcon /> : <HourglassIcon />;
  }

  const accent = ACCENT[variant];

  return (
    <div className="c4-strip w-full max-w-sm rounded-2xl px-4 py-3 flex items-center justify-between gap-3 relative overflow-hidden">
      <span className="absolute left-0 top-0 bottom-0 w-1" style={{ background: accent }} aria-hidden="true" />

      <div className="flex items-center gap-3 pl-2 min-w-0">
        <div className="c4-strip-badge c4-mono px-2.5 py-1 rounded-lg shrink-0" style={{ color: accent }}>
          {badge}
        </div>
        <span className="c4-title text-[#f3f4f8] truncate">{text}</span>
      </div>

      <div
        className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
        style={{ background: `${accent}26`, border: `1px solid ${accent}4D`, color: accent }}
      >
        {icon}
      </div>
    </div>
  );
}

const CELL_PX = 56; // 48px cell + the 8px gap between rows

function Board({
  board,
  lastMove,
  winningLine,
  onDrop,
  disabled,
}: {
  board: C4Cell[][];
  lastMove: { row: number; col: number } | null;
  winningLine: Array<{ row: number; col: number }> | null;
  onDrop: (col: number) => void;
  disabled: boolean;
}) {
  const cols = board[0]?.length ?? 7;
  const rows = board.length;

  // Diff against the previous board to find the cell a move just landed in,
  // so only that piece plays the drop animation (not the whole board). Runs
  // for both your own (optimistic) and the opponent's (polled) moves, since
  // both flow through the same `board` prop.
  const prevBoardRef = useRef<C4Cell[][] | null>(null);
  const [dropCell, setDropCell] = useState<{ row: number; col: number } | null>(null);

  useEffect(() => {
    const prev = prevBoardRef.current;
    prevBoardRef.current = board;
    if (!prev) return;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (prev[r][c] === 0 && board[r][c] !== 0) {
          setDropCell({ row: r, col: c });
          return;
        }
      }
    }
  }, [board, rows, cols]);

  const winningSet = useMemo(() => new Set((winningLine ?? []).map((cell) => `${cell.row}-${cell.col}`)), [winningLine]);

  return (
    <div className="c4-board-shell rounded-[28px] p-4 flex gap-2">
      {Array.from({ length: cols }, (_, col) => (
        <button
          key={col}
          onClick={() => onDrop(col)}
          disabled={disabled}
          aria-label={`Drop in column ${col + 1}`}
          className="group flex flex-col items-center gap-2"
        >
          <span className="w-10 h-5 flex items-center justify-center text-[#9ca3b8]/50 group-disabled:text-[#9ca3b8]/20">
            <ChevronDownIcon />
          </span>
          {Array.from({ length: rows }, (_, row) => {
            const cell = board[row][col];
            const isDropping = dropCell?.row === row && dropCell?.col === col;
            const isWinning = winningSet.has(`${row}-${col}`);
            const isLastMove = !isWinning && lastMove?.row === row && lastMove?.col === col;
            return (
              <div
                key={row}
                onAnimationEnd={() => isDropping && setDropCell(null)}
                style={
                  isDropping
                    ? ({
                        "--drop-distance": `${-(row + 1) * CELL_PX}px`,
                        // Deeper rows fall farther, so they get more time --
                        // a piece landing at the bottom shouldn't travel at
                        // the same visual speed as one landing near the top.
                        "--drop-duration": `${380 + row * 42}ms`,
                      } as React.CSSProperties)
                    : undefined
                }
                className={`relative w-12 h-12 rounded-full ${cell === 0 ? "c4-board-well" : cell === 1 ? "c4-disc c4-disc-p1" : "c4-disc c4-disc-p2"} ${
                  isDropping ? "animate-c4-drop" : ""
                } ${isWinning ? "c4-cell-winning" : ""} ${isLastMove ? "c4-cell-last-move" : ""}`}
              />
            );
          })}
        </button>
      ))}
    </div>
  );
}

function ChevronDownIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M6 9l6 6 6-6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ReplayIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M4 4v5h5M20 20v-5h-5M19.5 9A8 8 0 0 0 5.6 6.1M4.5 15A8 8 0 0 0 18.4 17.9"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function TrophyIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M8 21h8M12 17v4M7 4h10v4a5 5 0 0 1-10 0V4ZM7 5H4a3 3 0 0 0 3 3M17 5h3a3 3 0 0 1-3 3"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function XIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function FlagIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M5 21V4m0 1h12l-2.5 3.5L17 12H5"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function HourglassIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M6 3h12M6 21h12M7 3c0 4 10 5 10 9s-10 5-10 9M17 3c0 4-10 5-10 9s10 5 10 9"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function DotIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" />
      <circle cx="12" cy="12" r="4" fill="currentColor" />
    </svg>
  );
}
