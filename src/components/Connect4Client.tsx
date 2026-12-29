"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { getJson, postJson } from "@/lib/client/api";
import { loadIdentity } from "@/lib/client/identity";
import type { C4View } from "@/lib/engine/connect4";
import type { C4Cell } from "@/types/domain";

const POLL_MS = 1500;

export default function Connect4Client({ gameId }: { gameId: string }) {
  const router = useRouter();
  const [view, setView] = useState<C4View | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [moving, setMoving] = useState(false);

  const poll = useCallback(async () => {
    try {
      const res = await getJson<{ view: C4View }>(`/api/connect4/${gameId}`);
      setView(res.view);
    } catch {
      // transient network hiccup; next poll will retry
    }
  }, [gameId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional: fetch on mount, then poll for the opponent's move
    poll();
    const id = setInterval(poll, POLL_MS);
    return () => clearInterval(id);
  }, [poll]);

  async function handleDrop(col: number) {
    if (moving) return;
    setMoving(true);
    setError(null);
    try {
      await postJson(`/api/connect4/${gameId}/move`, { col });
      await poll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't make that move");
    } finally {
      setMoving(false);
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
    const identity = loadIdentity();
    if (!identity) {
      router.push("/");
      return;
    }
    try {
      const result = await postJson<{ gameId: string }>("/api/connect4/enter", identity);
      router.push(`/c4/${result.gameId}`);
    } catch {
      router.push("/games");
    }
  }

  if (!view) {
    return (
      <main className="c4-page c4-body flex-1 flex items-center justify-center text-[#a9abb2]">Loading…</main>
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

  return (
    <main className="c4-page c4-body flex-1 flex flex-col items-center justify-center px-4 py-8 gap-5 text-center">
      <div className="w-full max-w-sm flex flex-col gap-3">
        {you && <PlayerCard nickname={you.nickname} slot={you.slot} isYou online={you.online} subtitle={subtitleFor(view, true, youWon, youLost, yourTurn)} />}

        <div>
          <h1 className="c4-display">Connect 4</h1>
        </div>

        {opponent ? (
          <PlayerCard
            nickname={opponent.nickname}
            slot={opponent.slot}
            isYou={false}
            online={opponent.online}
            subtitle={subtitleFor(
              view,
              false,
              view.winnerSlot === opponent.slot,
              view.winnerSlot !== null && view.winnerSlot !== opponent.slot,
              view.status === "active" && view.turnSlot === opponent.slot,
            )}
          />
        ) : (
          <div className="c4-card-muted rounded-[14px] px-4 py-5">
            <p className="c4-label-sm text-[#a9abb2]">Looking for an opponent nearby…</p>
          </div>
        )}
      </div>

      {disconnectSeconds !== null && (
        <span className="c4-badge-amber inline-flex items-center gap-2 px-4 py-1.5 rounded-full">
          <span className="c4-label-lg">Opponent disconnected — match ends in {disconnectSeconds}s if they don&apos;t come back.</span>
        </span>
      )}

      <StatusBadge view={view} yourTurn={yourTurn} youWon={youWon} youLost={youLost} />

      <Board view={view} onDrop={handleDrop} disabled={moving || !yourTurn} />

      {error && <p className="text-[#ffb4ab] text-sm">{error}</p>}

      <div className="c4-card rounded-[14px] p-2 flex flex-wrap items-center justify-center gap-2 mt-1">
        {(view.status === "won" || view.status === "draw" || view.status === "abandoned") && (
          <button
            onClick={handlePlayAgain}
            className="c4-primary-btn inline-flex items-center justify-center gap-2 px-5 py-3 rounded-[12px] c4-label-lg transition-opacity"
          >
            <ReplayIcon />
            Play again
          </button>
        )}

        <button
          onClick={handleEndGame}
          className="c4-surface-high inline-flex items-center justify-center px-5 py-3 rounded-[12px] c4-label-lg text-[#e1e2e9] transition-colors"
        >
          End game
        </button>
      </div>
    </main>
  );
}

function subtitleFor(view: C4View, isYou: boolean, won: boolean, lost: boolean, isThisSlotsTurn: boolean): string {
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

function PlayerCard({
  nickname,
  slot,
  isYou,
  online,
  subtitle,
}: {
  nickname: string;
  slot: 1 | 2;
  isYou: boolean;
  online: boolean;
  subtitle: string;
}) {
  return (
    <div className={`${isYou ? "c4-card" : "c4-card-muted"} rounded-[14px] px-4 py-3 flex items-center gap-3 text-left`}>
      <div className={`w-10 h-10 rounded-full c4-disc ${slot === 1 ? "c4-disc-p1" : "c4-disc-p2"} shrink-0 flex items-center justify-center`}>
        <span className="w-5 h-5 rounded-full border border-white/20" />
      </div>
      <div className="flex flex-col gap-0.5 min-w-0">
        <div className="flex items-center gap-2">
          <h2 className="c4-title truncate">{isYou ? "You" : nickname}</h2>
          <span className={`inline-block w-2.5 h-2.5 rounded-full shrink-0 ${online ? "c4-dot-online" : "c4-dot-offline"}`} />
        </div>
        <p className="c4-label-sm text-[#a9abb2]">
          {isYou ? "You" : "Opponent"} · {subtitle}
        </p>
      </div>
    </div>
  );
}

function StatusBadge({
  view,
  yourTurn,
  youWon,
  youLost,
}: {
  view: C4View;
  yourTurn: boolean;
  youWon: boolean;
  youLost: boolean;
}) {
  let variant: "win" | "loss" | "neutral" | "muted" = "muted";
  let text: string;

  if (view.status === "waiting") {
    text = "Waiting for another player nearby…";
    variant = "muted";
  } else if (view.status === "won") {
    text = youWon ? "You won!" : youLost ? "You lost" : "Game over";
    variant = youWon ? "win" : youLost ? "loss" : "neutral";
  } else if (view.status === "draw") {
    text = "It's a draw";
    variant = "neutral";
  } else if (view.status === "abandoned") {
    if (youWon) {
      text = "Opponent left — you win!";
      variant = "win";
    } else if (youLost) {
      text = "You were disconnected too long — match ended";
      variant = "loss";
    } else {
      text = "Match ended — both players disconnected";
      variant = "neutral";
    }
  } else if (view.yourSlot === null) {
    text = "Watching this game";
    variant = "muted";
  } else {
    text = yourTurn ? "Your turn — drop a disc" : "Opponent's turn";
    variant = yourTurn ? "neutral" : "muted";
  }

  const className = {
    win: "c4-badge-win",
    loss: "c4-badge-loss",
    neutral: "c4-badge-neutral",
    muted: "c4-badge-muted",
  }[variant];

  return (
    <span className={`${className} inline-flex items-center gap-2 px-4 py-1.5 rounded-full`}>
      {variant === "win" && <TrophyIcon />}
      <span className="c4-label-lg">{text}</span>
    </span>
  );
}

const CELL_PX = 44; // 40px cell + the 4px gap between rows

function Board({ view, onDrop, disabled }: { view: C4View; onDrop: (col: number) => void; disabled: boolean }) {
  const cols = view.board[0]?.length ?? 7;
  const rows = view.board.length;

  // Diff against the previous board to find the cell a move just landed in,
  // so only that piece plays the drop animation (not the whole board).
  const prevBoardRef = useRef<C4Cell[][] | null>(null);
  const [dropCell, setDropCell] = useState<{ row: number; col: number } | null>(null);

  useEffect(() => {
    const prev = prevBoardRef.current;
    prevBoardRef.current = view.board;
    if (!prev) return;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (prev[r][c] === 0 && view.board[r][c] !== 0) {
          setDropCell({ row: r, col: c });
          return;
        }
      }
    }
  }, [view.board, rows, cols]);

  return (
    <div className="c4-board-shell rounded-[20px] p-3 shadow-2xl inline-flex gap-1">
      {Array.from({ length: cols }, (_, col) => (
        <button
          key={col}
          onClick={() => onDrop(col)}
          disabled={disabled}
          aria-label={`Drop in column ${col + 1}`}
          className="group flex flex-col items-center gap-1 disabled:opacity-40"
        >
          <span className="w-10 h-5 flex items-center justify-center text-[#a9abb2] group-disabled:text-[#5c616b]">
            <ChevronDownIcon />
          </span>
          {Array.from({ length: rows }, (_, row) => {
            const cell = view.board[row][col];
            const isDropping = dropCell?.row === row && dropCell?.col === col;
            return (
              <div
                key={row}
                onAnimationEnd={() => isDropping && setDropCell(null)}
                style={isDropping ? ({ "--drop-distance": `${-(row + 1) * CELL_PX}px` } as React.CSSProperties) : undefined}
                className={`w-10 h-10 rounded-full ${cell === 0 ? "c4-board-well" : cell === 1 ? "c4-disc c4-disc-p1" : "c4-disc c4-disc-p2"} ${
                  isDropping ? "animate-c4-drop" : ""
                }`}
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
