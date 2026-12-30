"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { getJson, postJson } from "@/lib/client/api";
import { useJodiSocket } from "@/lib/client/useJodiSocket";
import type { JodiRoomView, JodiReplayViewEntry } from "@/lib/engine/jodiRooms";
import { JODI_LABELS, JodiIcon } from "@/components/jodi/JodiIcons";

// Fallback only, while the socket is down (or in local `next dev`, which has
// no custom server/socket at all) -- the live state itself arrives directly
// over the WebSocket (see useJodiSocket.ts), not as a wake-up signal that
// triggers a separate fetch.
const POLL_MS = 3000;
const CARD_COUNT = 48;

export default function JodiClient({ gameId }: { gameId: string }) {
  const router = useRouter();
  const [view, setView] = useState<JodiRoomView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [flipping, setFlipping] = useState(false);
  const [debug] = useState(() => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("debug") === "1");

  // Drawn locally the instant you tap a card, before the server round-trip
  // resolves, so it starts turning (and blocks other taps) without waiting
  // on the network. Cleared once a server state whose version has moved past
  // the flip we sent arrives (or an explicit rejection for that exact move).
  const [optimisticIndex, setOptimisticIndex] = useState<number | null>(null);
  const pendingMoveVersionRef = useRef<number | null>(null);
  const pendingMoveIdRef = useRef<string | null>(null);

  // Replay-on-return: a snapshot of what we missed, played back locally one
  // flip at a time. Each step is only acknowledged to the server (advancing
  // our seenFlipCount, unblocking our own next flip) once it has actually
  // been shown -- sending the ack is never done ahead of the animation.
  const [replayQueue, setReplayQueue] = useState<JodiReplayViewEntry[] | null>(null);
  const [replayBaseSeen, setReplayBaseSeen] = useState(0);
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

  const applyView = useCallback((next: JodiRoomView) => {
    setView((prev) => {
      if (prev && next.version < prev.version) return prev; // stale/out-of-order -- ignore
      if (prev?.revealedBy) prevRevealedByRef.current = prev.revealedBy;
      return next;
    });
    if (pendingMoveVersionRef.current !== null && next.version > pendingMoveVersionRef.current) {
      pendingMoveVersionRef.current = null;
      pendingMoveIdRef.current = null;
      setOptimisticIndex(null);
      setFlipping(false);
    }
  }, []);

  const poll = useCallback(async () => {
    try {
      const res = await getJson<{ view: JodiRoomView }>(`/api/jodi/${gameId}`);
      applyView(res.view);
    } catch {
      // transient network hiccup; next poll will retry
    }
  }, [gameId, applyView]);

  useEffect(() => {
    poll();
  }, [poll]);

  const handleFlipRejected = useCallback((moveId: string, reason: string) => {
    if (pendingMoveIdRef.current !== moveId) return; // already resolved/superseded
    pendingMoveVersionRef.current = null;
    pendingMoveIdRef.current = null;
    setOptimisticIndex(null);
    setFlipping(false);
    setError(
      reason === "not_your_turn"
        ? "Not your turn"
        : reason === "pending_mismatch"
          ? "Wait for the cards to flip back"
          : reason === "pending_replay"
            ? "Catching you up first…"
            : "Couldn't flip that card",
    );
  }, []);

  const { connected, sendFlip, sendReplayAck, debugStats } = useJodiSocket(gameId, applyView, handleFlipRejected, debug);

  useEffect(() => {
    // Poll every 3s only while the socket is down -- it's a backstop here,
    // not the primary sync path, which is the socket itself.
    if (connected) return;
    const id = setInterval(poll, POLL_MS);
    return () => clearInterval(id);
  }, [connected, poll]);

  // Detect newly-matched pairs between states, for the glow pulse + chime.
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
      // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional: snapshots the server backlog once, to drive the replay animation below independent of further pushes
      setReplayQueue(view.pendingReplay);
      setReplayBaseSeen(view.yourSeenFlipCount ?? 0);
      setReplayIndex(0);
      setReplayFinished(false);
      setReplayOpenIndices(new Set());
      setReplaySymbols(new Map());
    }
  }, [view, replayQueue]);

  // Drives the replay animation, one flip at a time -- each step sends an ack
  // for exactly how many flips have now been shown, never ahead of it.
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
      const shown = replayBaseSeen + replayIndex + 1;
      if (!sendReplayAck(shown)) {
        postJson(`/api/jodi/${gameId}/replay-ack`, { upTo: shown }).catch(() => {});
      }
      setReplayIndex((i) => i + 1);
    }, delay);
    return () => clearTimeout(timer);
  }, [replayQueue, replayIndex, replayFinished, replayBaseSeen, playMatchChime, sendReplayAck, gameId]);

  async function continueAfterReplay() {
    setAcking(true);
    try {
      setReplayQueue(null);
      setReplayIndex(0);
      setReplayFinished(false);
      setReplayOpenIndices(new Set());
      setReplaySymbols(new Map());
      await poll();
    } finally {
      setAcking(false);
    }
  }

  function watchReplayAgain() {
    setReplayIndex(0);
    setReplayFinished(false);
    setReplayOpenIndices(new Set());
    setReplaySymbols(new Map());
  }

  // Read from refs, not closed-over state, so this callback's identity stays
  // stable across every state push -- otherwise every card would re-render
  // on every broadcast just because `onFlip` changed identity, defeating the
  // point of memoizing <Card> below.
  const viewRef = useRef(view);
  const flippingRef = useRef(flipping);
  const replayQueueRef = useRef(replayQueue);
  useEffect(() => {
    viewRef.current = view;
    flippingRef.current = flipping;
    replayQueueRef.current = replayQueue;
  });

  const handleFlip = useCallback(
    async (index: number) => {
      const current = viewRef.current;
      if (!current || flippingRef.current || replayQueueRef.current) return;
      if (current.status !== "active" || current.yourSlot !== current.turnSlot) return;
      if (current.open.length >= 2) return; // a mismatch is still settling
      if (current.board[index] !== null) return; // already revealed or already open

      ensureAudio();
      const moveId = crypto.randomUUID();
      setFlipping(true);
      setError(null);
      setOptimisticIndex(index);
      pendingMoveVersionRef.current = current.version;
      pendingMoveIdRef.current = moveId;

      const sentOverSocket = sendFlip(index, moveId, current.version);
      if (!sentOverSocket) {
        try {
          const res = await postJson<{ view?: JodiRoomView }>(`/api/jodi/${gameId}/flip`, { position: index, moveId, version: current.version });
          if (res.view) applyView(res.view);
        } catch (err) {
          pendingMoveVersionRef.current = null;
          pendingMoveIdRef.current = null;
          setOptimisticIndex(null);
          setFlipping(false);
          setError(err instanceof Error ? err.message : "Couldn't flip that card");
        }
      }
    },
    [gameId, applyView, sendFlip, ensureAudio],
  );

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
    try {
      const result = await postJson<{ gameId: string }>("/api/jodi/enter", {});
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
      {debug && (
        <div className="fixed top-2 left-2 z-50 rounded-lg bg-black/80 text-[11px] text-white font-mono px-3 py-2 leading-tight space-y-0.5">
          <div>socket: {connected ? "open" : "down (polling)"}</div>
          <div>server: {view.serverMs}ms</div>
          <div>
            ping: {debugStats.pingMedianMs ?? "–"}ms (p95 {debugStats.pingP95Ms ?? "–"}ms)
          </div>
          <div>
            flip→opponent: {debugStats.flipToOpponentMedianMs ?? "–"}ms (p95 {debugStats.flipToOpponentP95Ms ?? "–"}ms)
          </div>
        </div>
      )}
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
            <p className="jodi-label-sm text-[#9ca3b8]">Looking for an opponent…</p>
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

function subtitleFor(view: JodiRoomView, isYou: boolean, won: boolean, lost: boolean, isThisSlotsTurn: boolean): string {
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

function StatusStrip({ view, yourTurn, youWon, youLost }: { view: JodiRoomView; yourTurn: boolean; youWon: boolean; youLost: boolean }) {
  let variant: StatusVariant = "muted";
  let text: string;
  let badge: string;

  if (view.status === "waiting") {
    text = "Waiting for another player…";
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
  view: JodiRoomView;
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
          return (
            <Card
              key={i}
              index={i}
              symbol={symbol}
              flipped={flipped}
              matchedBy={matchedBy}
              glowing={glowIndices.has(i)}
              onFlip={onFlip}
              disabled={disabled || flipped}
            />
          );
        })}
      </div>
    </div>
  );
}

// Memoized so a broadcast that only changes a couple of cards only
// re-renders those cards' DOM, not all 48 on every state push.
const Card = memo(function Card({
  index,
  symbol,
  flipped,
  matchedBy,
  glowing,
  onFlip,
  disabled,
}: {
  index: number;
  symbol: string | null;
  flipped: boolean;
  matchedBy: 1 | 2 | null;
  glowing: boolean;
  onFlip: (index: number) => void;
  disabled: boolean;
}) {
  const tintClass = matchedBy === 1 ? "jodi-matched-p1" : matchedBy === 2 ? "jodi-matched-p2" : "";
  const handleClick = useMemo(() => () => onFlip(index), [onFlip, index]);
  return (
    <button
      onClick={handleClick}
      disabled={disabled}
      aria-label={symbol && flipped ? JODI_LABELS[symbol] ?? symbol : `Face-down card ${index + 1}`}
      className="jodi-card aspect-square"
    >
      <div className={`jodi-card-inner ${flipped ? "jodi-flipped" : ""} ${glowing ? "jodi-glow-pulse" : ""}`}>
        <div className="jodi-card-face jodi-card-face-back" aria-hidden="true">
          <span className="w-2.5 h-2.5 rounded-full bg-current opacity-40" />
        </div>
        <div className={`jodi-card-face jodi-card-face-front ${tintClass}`}>{symbol && <JodiIcon symbol={symbol} />}</div>
      </div>
    </button>
  );
});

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
