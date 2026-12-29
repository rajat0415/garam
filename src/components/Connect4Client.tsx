"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { getJson, postJson } from "@/lib/client/api";
import { loadIdentity } from "@/lib/client/identity";
import type { C4View } from "@/lib/engine/connect4";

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
    return <main className="flex-1 flex items-center justify-center text-white/60">Loading…</main>;
  }

  const yourTurn = view.yourSlot !== null && view.status === "active" && view.turnSlot === view.yourSlot;
  const youWon = (view.status === "won" || view.status === "abandoned") && view.winnerSlot === view.yourSlot;
  const youLost = (view.status === "won" || view.status === "abandoned") && view.winnerSlot !== null && view.winnerSlot !== view.yourSlot;

  const opponent = view.players.find((p) => p.slot !== view.yourSlot);
  const disconnectBanner =
    view.status === "active" && opponent?.disconnectedForMs != null
      ? Math.max(0, Math.ceil((view.disconnectGraceMs - opponent.disconnectedForMs) / 1000))
      : null;

  return (
    <main className="flex-1 flex flex-col items-center justify-center px-4 py-8 gap-6 text-center">
      <div>
        <h1 className="text-2xl font-bold">Connect 4</h1>
        <p className="text-white/50 text-sm mt-1">{view.area}</p>
      </div>

      <div className="flex gap-6 text-sm">
        {view.players.map((p) => (
          <span
            key={p.slot}
            className={`px-3 py-1 rounded-full ${
              view.yourSlot === p.slot ? "bg-white/20 font-semibold" : "bg-white/5 text-white/60"
            }`}
          >
            {p.nickname} {p.slot === 1 ? "🟠" : "🔵"} {p.online ? "🟢" : "⚫"}
          </span>
        ))}
      </div>

      {disconnectBanner !== null && (
        <p className="text-amber-400 text-sm">
          Opponent disconnected — match ends in {disconnectBanner}s if they don&apos;t come back.
        </p>
      )}

      <StatusLine view={view} yourTurn={yourTurn} youWon={youWon} youLost={youLost} />

      <Board view={view} onDrop={handleDrop} disabled={moving || !yourTurn} />

      {error && <p className="text-red-400 text-sm">{error}</p>}

      {(view.status === "won" || view.status === "draw" || view.status === "abandoned") && (
        <button onClick={handlePlayAgain} className="bg-orange-600 rounded-full px-6 py-3 font-semibold mt-2">
          Play again
        </button>
      )}

      <Link href="/games" className="bg-white/10 rounded-full px-4 py-2 text-sm text-white/60 mt-2">
        Switch game
      </Link>
    </main>
  );
}

function StatusLine({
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
  if (view.status === "waiting") {
    return <p className="text-white/60">Waiting for another player nearby…</p>;
  }
  if (view.status === "won") {
    return <p className={`text-xl font-bold ${youWon ? "text-green-400" : "text-red-400"}`}>{youWon ? "You won!" : youLost ? "You lost" : "Game over"}</p>;
  }
  if (view.status === "draw") {
    return <p className="text-xl font-bold text-white/70">It&apos;s a draw</p>;
  }
  if (view.status === "abandoned") {
    if (youWon) return <p className="text-xl font-bold text-green-400">Opponent left — you win!</p>;
    if (youLost) return <p className="text-xl font-bold text-red-400">You were disconnected too long — match ended</p>;
    return <p className="text-xl font-bold text-white/70">Match ended — both players disconnected</p>;
  }
  if (view.yourSlot === null) {
    return <p className="text-white/60">Watching this game</p>;
  }
  return <p className={`text-lg font-semibold ${yourTurn ? "text-orange-400" : "text-white/50"}`}>{yourTurn ? "Your turn" : "Opponent's turn"}</p>;
}

function Board({ view, onDrop, disabled }: { view: C4View; onDrop: (col: number) => void; disabled: boolean }) {
  const cols = view.board[0]?.length ?? 7;
  return (
    <div className="bg-blue-950/60 rounded-2xl p-2 inline-block">
      <div className="grid grid-cols-7 gap-1">
        {Array.from({ length: cols }, (_, col) => (
          <button
            key={col}
            onClick={() => onDrop(col)}
            disabled={disabled}
            className="w-10 h-10 flex items-center justify-center text-white/30 disabled:opacity-20"
            aria-label={`Drop in column ${col + 1}`}
          >
            ▼
          </button>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1 mt-1">
        {view.board.flatMap((row, rowIndex) =>
          row.map((cell, colIndex) => (
            <div
              key={`${rowIndex}-${colIndex}`}
              className={`w-10 h-10 rounded-full ${cell === 0 ? "bg-black/40" : cell === 1 ? "bg-orange-500" : "bg-sky-500"}`}
            />
          )),
        )}
      </div>
    </div>
  );
}
