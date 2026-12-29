"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { getJson, postJson } from "@/lib/client/api";
import { loadArea } from "@/lib/client/identity";
import { useLiveSignal } from "@/lib/client/useLiveSignal";
import type { JodiReplayEntry, JodiView } from "@/lib/engine/jodi";
import { JODI_LABELS, JodiIcon } from "@/components/jodi/JodiIcons";

// A fallback only -- the opponent's flip reaches this page instantly via the
// WebSocket push in useLiveSignal (server.ts's Change Stream watcher calls
// poll() the moment Mongo actually changes), so this is just a backstop.
const POLL_MS = 3000;
const CARD_COUNT = 48;

export default function JodiClient({ gameId }: { gameId: string }) {
  const router = useRouter();
  const [view, setView] = useState<JodiView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [flipping, setFlipping] = useState(false);
  const [optimisticIndex, setOptimisticIndex] = useState<number | null>(null);

  // Replay-on-return: a snapshot of what we missed, played back locally
  // before the server will accept any flip from us (see pendingReplay on the
  // server view / "pending_replay" in applyJodiFlip).
  const [replayQueue, setReplayQueue] = useState<JodiReplayEntry[] | null>(null);
  const [replayIndex, setReplayIndex] = useState(0);
  const [replayFinished, setReplayFinished] = useState(false);
  const [replayOpenIndices, setReplayOpenIndices] = useState<Set<number>>(new Set());
  const [replaySymbols, setReplaySymbols] = useState<Map<number, string>>(new Map());
  const [acking, setAcking] = useState(false);

  const [glowIndices, setGlowIndices] = useState<Set<number>>(new Set());
  const prevRevealedByRef = useRef<Array<1 | 2 | null> | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const playTone = useCallback((freq: number, startAt: number, duration: number) => {
    const ctx = audioCtxRef.current;
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = freq;
    osc.type = "sine";
    gain.gain.setValueAtTime(0.0001, ctx.currentTime + startAt);
    gain.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + startAt + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + startAt + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(ctx.currentTime + startAt);
    osc.stop(ctx.currentTime + startAt + duration + 0.05);
  }, []);

  const ensureAudio = useCallback(() => {
    if (audioCtxRef.current) return;
    if (typeof window === "undefined") return;
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    audioCtxRef.current = new Ctor();
  }, []);

  const playMatchChime = useCallback(() => {
    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    playTone(523, 0, 0.14);
    playTone(784, 0.1, 0.18);
  }, [playTone]);

  const poll = useCallback(async () => {
    try {
      const res = await getJson<{ view: JodiView }>(`/api/jodi/${gameId}`);
      setView((prev) => {
        if (prev?.revealedBy) prevRevealedByRef.current = prev.revealedBy;
        return res.view;
      });
    } catch {
      // transient network hiccup; next poll will retry
    }
  }, [gameId]);

  useEffect(() => {
    poll();
    const id = setInterval(poll, POLL_MS);
    return () => clearInterval(id);
  }, [poll]);

  useLiveSignal(`jodi:${gameId}`, poll);

  // Detect newly-matched pairs between polls, for the glow pulse + chime.
  useEffect(() => {
    if (!view) return;
    const prev = prevRevealedByRef.current;
    if (!prev) return;
    const changed: number[] = [];
    for (let i = 0; i < CARD_COUNT; i++) {
      if (prev[i] === null && view.revealedBy[i] !== null) changed.push(i);
    }
    if (changed.length > 0) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional: a one-shot visual pulse triggered by a server-confirmed match, not state we could derive during render
      setGlowIndices(new Set(changed));
      playMatchChime();
      const t = setTimeout(() => setGlowIndices(new Set()), 700);
      return () => clearTimeout(t);
    }
  }, [view, playMatchChime]);

  // Start a replay session the first time we see a non-empty backlog.
  useEffect(() => {
    if (!view) return;
    if (replayQueue === null && view.pendingReplay.length > 0) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional: snapshots the server backlog once, to drive the replay animation below independent of further polls
      setReplayQueue(view.pendingReplay);
      setReplayIndex(0);
      setReplayFinished(false);
      setReplayOpenIndices(new Set());
      setReplaySymbols(new Map());
    }
  }, [view, replayQueue]);

  // Drives the replay animation, one flip at a time.
  useEffect(() => {
    if (!replayQueue || replayFinished) return;
    if (replayIndex >= replayQueue.length) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional: marks the end of a timer-driven animation sequence, not render-derivable state
      setReplayFinished(true);
      return;
    }
    const entry = replayQueue[replayIndex];
    setReplaySymbols((prev) => new Map(prev).set(entry.index, entry.symbol));
    setReplayOpenIndices((prev) => new Set(prev).add(entry.index));
    if (entry.outcome === "opened_second_match") playMatchChime();

    const delay = entry.outcome === "opened_first" ? 550 : 1000;
    const timer = setTimeout(() => {
      if (entry.outcome === "opened_second_mismatch") {
        const prevEntry = replayQueue[replayIndex - 1];
        setReplayOpenIndices((prev) => {
          const next = new Set(prev);
          next.delete(entry.index);
          if (prevEntry) next.delete(prevEntry.index);
          return next;
        });
      }
      setReplayIndex((i) => i + 1);
    }, delay);
    return () => clearTimeout(timer);
  }, [replayQueue, replayIndex, replayFinished, playMatchChime]);

  async function continueAfterReplay() {
    setAcking(true);
    try {
      await postJson(`/api/jodi/${gameId}/replay-ack`, {});
    } catch {
      // best-effort -- the next ack attempt (or a fresh poll) will catch up
    } finally {
      setReplayQueue(null);
      setReplayIndex(0);
      setReplayFinished(false);
      setReplayOpenIndices(new Set());
      setReplaySymbols(new Map());
      setAcking(false);
      await poll();
    }
  }

  function watchReplayAgain() {
    setReplayIndex(0);
    setReplayFinished(false);
    setReplayOpenIndices(new Set());
    setReplaySymbols(new Map());
  }

  async function handleFlip(index: number) {
    if (!view || flipping || replayQueue) return;
    if (view.status !== "active" || view.yourSlot !== view.turnSlot) return;
    if (view.open.length >= 2) return; // a mismatch is still settling
    if (view.board[index] !== null) return; // already revealed or already open

    ensureAudio();
    setFlipping(true);
    setError(null);
    setOptimisticIndex(index);
    try {
      await postJson(`/api/jodi/${gameId}/flip`, { index });
      await poll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't flip that card");
    } finally {
      setOptimisticIndex(null);
      setFlipping(false);
    }
  }

  async function handleEndGame() {
    try {
      await postJson(`/api/jodi/${gameId}/end`, {});
    } catch {
      // best-effort -- still leave even if the request fails
    }
    router.push("/games");
  }

  async function handleRematch() {
    try {
      const result = await postJson<{ gameId: string }>(`/api/jodi/${gameId}/rematch`, {});
      router.push(`/jodi/${result.gameId}`);
    } catch {
      router.push("/games");
    }
  }

  async function handlePlayAgainPvp() {
    const area = loadArea();
    if (!area) {
      router.push("/");
      return;
    }
    try {
      const result = await postJson<{ gameId: string }>("/api/jodi/enter", { area });
      router.push(`/jodi/${result.gameId}`);
    } catch {
      router.push("/games");
    }
  }

  function shareOnWhatsApp() {
    if (typeof window === "undefined") return;
    const url = window.location.href;
    const text = `Play Jodi with me on GARAM — ${url}`;
    const nav = navigator as Navigator & { share?: (data: { title?: string; text?: string; url?: string }) => Promise<void> };
    if (nav.share) {
      nav.share({ title: "Jodi — GARAM", text, url }).catch(() => {});
    } else {
      window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank");
    }
  }

  if (!view) {
    return <main className="jodi-page jodi-body flex-1 flex items-center justify-center text-[#9ca3b8]">Loading…</main>;
  }

  const yourTurn = view.yourSlot !== null && view.status === "active" && view.turnSlot === view.yourSlot;
  const finished = view.status === "won" || view.status === "draw" || view.status === "abandoned";
  const youWon = finished && view.winnerSlot === view.yourSlot && view.winnerSlot !== null;
  const youLost = finished && view.winnerSlot !== null && view.winnerSlot !== view.yourSlot;

  const you = view.players.find((p) => p.slot === view.yourSlot) ?? null;
  const opponent = view.players.find((p) => p.slot !== view.yourSlot) ?? null;

  const showingReplay = replayQueue !== null;
  const canFlip = yourTurn && !showingReplay && view.pendingReplay.length === 0 && view.open.length < 2;

  return (
    <main className="jodi-page jodi-body flex-1 flex flex-col items-center px-4 py-8 gap-5">
      <header className="w-full max-w-sm flex items-center justify-center gap-2">
        <h1 className="jodi-display">Jodi</h1>
      </header>

      <div className="w-full max-w-sm grid grid-cols-[1fr_auto_1fr] items-center gap-3">
        {you && (
          <PlayerCapsule
            nickname="You"
            slot={you.slot}
            align="left"
            online={you.online}
            subtitle={subtitleFor(view, true, youWon, youLost, yourTurn)}
            score={view.scores[you.slot - 1]}
          />
        )}
        <span className="jodi-label-sm text-[#9ca3b8] px-1">vs</span>
        {opponent ? (
          <PlayerCapsule
            nickname={opponent.nickname}
            slot={opponent.slot}
            align="right"
            online={opponent.online}
            subtitle={subtitleFor(
              view,
              false,
              view.winnerSlot === opponent.slot,
              view.winnerSlot !== null && view.winnerSlot !== opponent.slot,
              view.status === "active" && view.turnSlot === opponent.slot,
            )}
            score={view.scores[opponent.slot - 1]}
          />
        ) : (
          <div className="rounded-[20px] px-4 py-5 text-right bg-[#181a26] border border-[#2d3145]">
            <p className="jodi-label-sm text-[#9ca3b8]">Looking for an opponent nearby…</p>
          </div>
        )}
      </div>

      <StatusStrip view={view} yourTurn={yourTurn} youWon={youWon} youLost={youLost} />

      {showingReplay && replayQueue && (
        <div className="jodi-strip w-full max-w-sm rounded-2xl px-4 py-3 flex flex-col gap-2">
          <p className="jodi-label-lg text-[#f3f4f8]">
            {replayFinished ? `Replayed ${replayQueue.length} missed flip${replayQueue.length === 1 ? "" : "s"}.` : "Catching you up on what you missed…"}
          </p>
          {replayFinished && (
            <div className="flex gap-2">
              <button onClick={continueAfterReplay} disabled={acking} className="jodi-primary-btn rounded-full px-4 py-2 jodi-label-sm font-semibold disabled:opacity-50">
                Continue
              </button>
              <button onClick={watchReplayAgain} className="jodi-surface-high rounded-full px-4 py-2 jodi-label-sm text-[#f3f4f8]">
                Watch again
              </button>
            </div>
          )}
        </div>
      )}

      <Board
        view={view}
        optimisticIndex={optimisticIndex}
        replayOpenIndices={replayOpenIndices}
        replaySymbols={replaySymbols}
        glowIndices={glowIndices}
        onFlip={handleFlip}
        disabled={!canFlip || flipping}
      />

      {error && <p className="text-[#fb7185] text-sm">{error}</p>}

      <div className="flex flex-wrap items-center justify-center gap-3 mt-1">
        {finished && (
          <button onClick={handleRematch} className="jodi-primary-btn inline-flex items-center justify-center gap-2 h-12 px-6 rounded-full jodi-label-lg shadow-lg active:scale-95 transition-transform">
            <ReplayIcon />
            Rematch
          </button>
        )}
        {finished && !view.vsComputer && (
          <button onClick={handlePlayAgainPvp} className="jodi-surface-high inline-flex items-center justify-center h-12 px-6 rounded-full jodi-label-lg text-[#f3f4f8] active:scale-95 transition-transform">
            Find a new opponent
          </button>
        )}
        {!view.vsComputer && (
          <button onClick={shareOnWhatsApp} className="jodi-surface-high inline-flex items-center justify-center gap-2 h-12 px-6 rounded-full jodi-label-lg text-[#f3f4f8] active:scale-95 transition-transform">
            <WhatsAppIcon />
            Remind on WhatsApp
          </button>
        )}
        <button onClick={handleEndGame} className="jodi-surface-high inline-flex items-center justify-center h-12 px-6 rounded-full jodi-label-lg text-[#f3f4f8] active:scale-95 transition-transform">
          End game
        </button>
      </div>
    </main>
  );
}

function subtitleFor(view: JodiView, isYou: boolean, won: boolean, lost: boolean, isThisSlotsTurn: boolean): string {
  if (view.status === "waiting") return "Waiting for an opponent…";
  if (view.status === "won") return won ? "Winner" : lost ? "Lost" : "Game over";
  if (view.status === "draw") return "Draw";
  if (view.status === "abandoned") {
    if (view.winnerSlot === null) return "Match voided";
    return won ? "Won — opponent's turn ran out" : "Turn ran out";
  }
  if (isThisSlotsTurn) return isYou ? "Your turn" : "Their turn";
  return "Waiting";
}

function PlayerCapsule({
  nickname,
  slot,
  align,
  online,
  subtitle,
  score,
}: {
  nickname: string;
  slot: 1 | 2;
  align: "left" | "right";
  online: boolean;
  subtitle: string;
  score: number;
}) {
  const dot = <span className={`w-2 h-2 rounded-full shrink-0 ${online ? "jodi-dot-online" : "jodi-dot-offline"}`} />;
  const text = (
    <div className={`flex flex-col min-w-0 ${align === "right" ? "items-end" : ""}`}>
      <div className="flex items-center gap-2">
        {align === "right" && dot}
        <span className="jodi-title text-[#f3f4f8] truncate">{nickname}</span>
        {align === "left" && dot}
      </div>
      <span className="jodi-label-sm text-[#9ca3b8]">{subtitle}</span>
    </div>
  );
  const scoreBadge = (
    <div
      className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 jodi-mono"
      style={{ background: slot === 1 ? "rgba(255,122,89,0.18)" : "rgba(92,184,255,0.18)", color: slot === 1 ? "#ffa088" : "#93d2ff" }}
    >
      {score}
    </div>
  );

  return (
    <div className={`rounded-[20px] px-4 py-3 flex items-center gap-3 bg-[#1b1d29] border border-[#2d3145] ${align === "right" ? "justify-end" : ""}`}>
      {align === "left" ? (
        <>
          {scoreBadge}
          {text}
        </>
      ) : (
        <>
          {text}
          {scoreBadge}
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

function formatRemaining(ms: number): string {
  const hours = Math.floor(ms / (60 * 60 * 1000));
  const mins = Math.floor((ms % (60 * 60 * 1000)) / (60 * 1000));
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

function StatusStrip({ view, yourTurn, youWon, youLost }: { view: JodiView; yourTurn: boolean; youWon: boolean; youLost: boolean }) {
  let variant: StatusVariant = "muted";
  let text: string;
  let badge: string;

  if (view.status === "waiting") {
    text = "Waiting for another player nearby…";
    badge = "···";
    variant = "muted";
  } else if (view.status === "won") {
    badge = youWon ? "WIN" : youLost ? "LOSS" : "—";
    text = youWon ? "You won!" : youLost ? "You lost" : "Game over";
    variant = youWon ? "win" : youLost ? "loss" : "neutral";
  } else if (view.status === "draw") {
    badge = "=";
    text = "It's a draw";
    variant = "neutral";
  } else if (view.status === "abandoned") {
    if (view.winnerSlot === null) {
      badge = "—";
      text = "Match voided — too few pairs were found";
      variant = "neutral";
    } else if (youWon) {
      badge = "WIN";
      text = "Opponent's turn ran out — you win!";
      variant = "win";
    } else {
      badge = "LOSS";
      text = "Your turn ran out — match ended";
      variant = "loss";
    }
  } else if (view.yourSlot === null) {
    badge = "···";
    text = "Watching this game";
    variant = "muted";
  } else {
    badge = `P${view.turnSlot}`;
    variant = view.turnSlot === 1 ? "p1" : "p2";
    text = yourTurn ? "Your turn — pick a card" : "Opponent's turn";
  }

  const accent = ACCENT[variant];

  return (
    <div className="jodi-strip w-full max-w-sm rounded-2xl px-4 py-3 flex items-center justify-between gap-3 relative overflow-hidden">
      <span className="absolute left-0 top-0 bottom-0 w-1" style={{ background: accent }} aria-hidden="true" />
      <div className="flex items-center gap-3 pl-2 min-w-0">
        <div className="jodi-strip-badge jodi-mono px-2.5 py-1 rounded-lg shrink-0" style={{ color: accent }}>
          {badge}
        </div>
        <span className="jodi-title text-[#f3f4f8] truncate">{text}</span>
      </div>
      <div className="flex flex-col items-end shrink-0">
        <span className="jodi-label-sm text-[#9ca3b8]">{view.pairsLeft} pairs left</span>
        {view.turnDeadlineMs !== null && view.status === "active" && (
          <span className="jodi-label-sm text-[#9ca3b8]">{formatRemaining(view.turnDeadlineMs)} to move</span>
        )}
      </div>
    </div>
  );
}

function Board({
  view,
  optimisticIndex,
  replayOpenIndices,
  replaySymbols,
  glowIndices,
  onFlip,
  disabled,
}: {
  view: JodiView;
  optimisticIndex: number | null;
  replayOpenIndices: Set<number>;
  replaySymbols: Map<number, string>;
  glowIndices: Set<number>;
  onFlip: (index: number) => void;
  disabled: boolean;
}) {
  return (
    <div className="jodi-card-shell rounded-[28px] p-3 w-full max-w-sm">
      <div className="grid grid-cols-6 sm:grid-cols-8 gap-1.5 sm:gap-2">
        {Array.from({ length: CARD_COUNT }, (_, i) => {
          const serverSymbol = view.board[i];
          const replaySymbol = replaySymbols.get(i) ?? null;
          const symbol = serverSymbol ?? replaySymbol;
          const flipped = serverSymbol !== null || replayOpenIndices.has(i) || i === optimisticIndex;
          const matchedBy = view.revealedBy[i];
          const tintClass = matchedBy === 1 ? "jodi-matched-p1" : matchedBy === 2 ? "jodi-matched-p2" : "";
          const isFaceDisabled = disabled || flipped;
          return (
            <button
              key={i}
              onClick={() => onFlip(i)}
              disabled={isFaceDisabled}
              aria-label={symbol && flipped ? JODI_LABELS[symbol] ?? symbol : `Face-down card ${i + 1}`}
              className="jodi-card aspect-square"
            >
              <div className={`jodi-card-inner ${flipped ? "jodi-flipped" : ""} ${glowIndices.has(i) ? "jodi-glow-pulse" : ""}`}>
                <div className="jodi-card-face jodi-card-face-back" aria-hidden="true">
                  <span className="w-2.5 h-2.5 rounded-full bg-current opacity-40" />
                </div>
                <div className={`jodi-card-face jodi-card-face-front ${tintClass}`}>
                  {symbol && <JodiIcon symbol={symbol} className="w-[60%] h-[60%]" />}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function ReplayIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4 4v5h5M20 20v-5h-5M19.5 9A8 8 0 0 0 5.6 6.1M4.5 15A8 8 0 0 0 18.4 17.9" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function WhatsAppIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M20 12a8 8 0 1 1-13.3 6L4 20l2.2-2.6A8 8 0 1 1 20 12Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M9 10.5c.3 2.5 2 4.2 4.5 4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}
