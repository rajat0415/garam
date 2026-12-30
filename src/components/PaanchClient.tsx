"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { getJson, postJson } from "@/lib/client/api";
import { usePaanchSocket } from "@/lib/client/usePaanchSocket";
import type { PaanchRoomView } from "@/lib/engine/paanchRooms";
import { PAANCH_GUESS_WORDS } from "@/lib/words/paanchGuesses";
import { PaanchOwnBoard, PaanchMiniOpponentBoard, PaanchKeyboard, deriveLetterStatus, PAANCH_WORD_LENGTH } from "@/components/paanch/PaanchBoardUI";

const POLL_MS = 3000;
const GUESS_WORD_SET = new Set(PAANCH_GUESS_WORDS);

export default function PaanchClient({ gameId }: { gameId: string }) {
  const router = useRouter();
  const [view, setView] = useState<PaanchRoomView | null>(null);
  const [typing, setTyping] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [shaking, setShaking] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [debug] = useState(() => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("debug") === "1");

  const pendingGuessIdRef = useRef<string | null>(null);
  const pendingWordRef = useRef<string>("");
  const pendingGuessCountRef = useRef<number>(0);

  const applyView = useCallback((next: PaanchRoomView) => {
    setView((prev) => {
      if (prev && next.version < prev.version) return prev;
      return next;
    });
    if (pendingGuessIdRef.current && next.yourGuesses.length > pendingGuessCountRef.current) {
      pendingGuessIdRef.current = null;
      pendingWordRef.current = "";
      setSubmitting(false);
    }
  }, []);

  const poll = useCallback(async () => {
    try {
      const res = await getJson<{ view: PaanchRoomView }>(`/api/paanch/${gameId}`);
      applyView(res.view);
    } catch {
      // transient; next poll retries
    }
  }, [gameId, applyView]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional: fetch on mount, the socket takes over after that
    poll();
  }, [poll]);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, []);

  const handleGuessRejected = useCallback((guessId: string, reason: string) => {
    if (pendingGuessIdRef.current !== guessId) return;
    pendingGuessIdRef.current = null;
    setTyping(pendingWordRef.current);
    pendingWordRef.current = "";
    setSubmitting(false);
    setError(
      reason === "not_in_dictionary"
        ? "Not in word list"
        : reason === "countdown_active"
          ? "Wait for the countdown"
          : reason === "already_finished"
            ? "You're out of tries"
            : reason === "not_active"
              ? "This match isn't active"
              : "Couldn't submit that guess",
    );
  }, []);

  const { connected, sendGuess, sendRematchRequest, debugStats } = usePaanchSocket(gameId, applyView, handleGuessRejected, debug);

  useEffect(() => {
    if (connected) return;
    const id = setInterval(poll, POLL_MS);
    return () => clearInterval(id);
  }, [connected, poll]);

  const finished = view ? view.status === "won" || view.status === "draw" || view.status === "abandoned" : false;
  const countdownActive = view?.countdownEndsAt !== null && view?.countdownEndsAt !== undefined && now < view.countdownEndsAt;
  const canType = !!view && view.status === "active" && !countdownActive && !view.yourFinished && !submitting;

  const submitGuess = useCallback(
    (word: string) => {
      if (!view) return;
      if (word.length !== PAANCH_WORD_LENGTH) return;
      if (!GUESS_WORD_SET.has(word)) {
        setShaking(true);
        setError("Not in word list");
        setTimeout(() => setShaking(false), 400);
        return;
      }
      setError(null);
      const guessId = crypto.randomUUID();
      pendingGuessIdRef.current = guessId;
      pendingWordRef.current = word;
      pendingGuessCountRef.current = view.yourGuesses.length;
      setSubmitting(true);
      setTyping("");

      const sentOverSocket = sendGuess(word, guessId, view.version);
      if (!sentOverSocket) {
        postJson<{ view?: PaanchRoomView }>(`/api/paanch/${gameId}/guess`, { word, guessId })
          .then((res) => {
            if (res.view) applyView(res.view);
          })
          .catch((err) => {
            pendingGuessIdRef.current = null;
            setTyping(word);
            setSubmitting(false);
            setError(err instanceof Error ? err.message : "Couldn't submit that guess");
          });
      }
    },
    [view, gameId, applyView, sendGuess],
  );

  const handleKey = useCallback(
    (letter: string) => {
      if (!canType) return;
      setTyping((t) => (t.length < PAANCH_WORD_LENGTH ? t + letter : t));
    },
    [canType],
  );
  const handleBackspace = useCallback(() => {
    if (!canType) return;
    setTyping((t) => t.slice(0, -1));
  }, [canType]);
  const handleEnter = useCallback(() => {
    if (!canType) return;
    if (typing.length !== PAANCH_WORD_LENGTH) {
      setShaking(true);
      setTimeout(() => setShaking(false), 400);
      return;
    }
    submitGuess(typing);
  }, [canType, typing, submitGuess]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (!canType) return;
      if (e.key === "Enter") {
        handleEnter();
      } else if (e.key === "Backspace") {
        handleBackspace();
      } else if (/^[a-zA-Z]$/.test(e.key)) {
        handleKey(e.key.toLowerCase());
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [canType, handleEnter, handleBackspace, handleKey]);

  async function handleEndGame() {
    try {
      await postJson(`/api/paanch/${gameId}/end`, {});
    } catch {
      // best-effort -- still leave even if the request fails
    }
    router.push("/games");
  }

  async function handleRequestRematch() {
    const sentOverSocket = sendRematchRequest();
    if (!sentOverSocket) {
      try {
        const res = await postJson<{ view: PaanchRoomView }>(`/api/paanch/${gameId}/rematch-request`, {});
        applyView(res.view);
      } catch {
        // best-effort
      }
    }
  }

  if (!view) {
    return <main className="paanch-page paanch-body flex-1 flex items-center justify-center text-[#9ca3b8]">Loading…</main>;
  }

  const you = { nickname: "You", finished: view.yourFinished, triesUsed: view.yourGuesses.length, rematchReady: view.yourRematchReady };
  const opponent = view.opponents[0] ?? null;
  const youWon = finished && view.winnerSlot === view.yourSlot && view.winnerSlot !== null;
  const youLost = finished && view.winnerSlot !== null && view.winnerSlot !== view.yourSlot;
  const letterStatus = deriveLetterStatus(view.yourGuesses);

  const countdownSecondsLeft = view.countdownEndsAt && countdownActive ? Math.max(0, Math.ceil((view.countdownEndsAt - now) / 1000)) : null;

  return (
    <main className="paanch-page paanch-body flex-1 flex flex-col items-center px-4 py-6 gap-4">
      {debug && (
        <div className="fixed top-2 left-2 z-50 rounded-lg bg-black/80 text-[11px] text-white font-mono px-3 py-2 leading-tight space-y-0.5">
          <div>socket: {connected ? "open" : "down (polling)"}</div>
          <div>server: {view.serverMs}ms</div>
          <div>
            ping: {debugStats.pingMedianMs ?? "–"}ms (p95 {debugStats.pingP95Ms ?? "–"}ms)
          </div>
          <div>
            guess→opponent: {debugStats.guessToOpponentMedianMs ?? "–"}ms (p95 {debugStats.guessToOpponentP95Ms ?? "–"}ms)
          </div>
        </div>
      )}

      <header className="w-full max-w-sm flex items-center justify-center gap-2">
        <h1 className="paanch-display">Paanch</h1>
      </header>

      <PaanchStatusStrip view={view} youWon={youWon} youLost={youLost} countdownSecondsLeft={countdownSecondsLeft} />

      <div className="w-full max-w-sm flex items-start justify-center gap-4">
        <div className="flex flex-col items-center gap-2">
          <span className="paanch-label-sm" style={{ color: "#9ca3b8" }}>
            You ({you.triesUsed}/{view.maxTries})
          </span>
          <div className={shaking ? "paanch-shake" : ""}>
            <PaanchOwnBoard guesses={view.yourGuesses} typing={typing} maxTries={view.maxTries} finished={view.yourFinished} />
          </div>
        </div>
        {opponent && (
          <div className="flex flex-col items-center gap-2 pt-1">
            <span className="paanch-label-sm truncate max-w-[80px]" style={{ color: "#9ca3b8" }}>
              {opponent.nickname} ({opponent.triesUsed}/{view.maxTries})
            </span>
            <span className={`paanch-label-sm inline-flex items-center gap-1`}>
              <span className={`w-1.5 h-1.5 rounded-full ${opponent.online ? "paanch-dot-online" : "paanch-dot-offline"}`} />
            </span>
            <PaanchMiniOpponentBoard guessMarks={opponent.guessMarks} maxTries={view.maxTries} />
          </div>
        )}
      </div>

      {error && <p className="paanch-error text-sm">{error}</p>}

      {!finished && <PaanchKeyboard onKey={handleKey} onEnter={handleEnter} onBackspace={handleBackspace} letterStatus={letterStatus} disabled={!canType} />}

      {finished && (
        <div className="flex flex-col items-center gap-2">
          <p className="paanch-label-lg">
            The word was <span className="paanch-mono uppercase">{view.secretWord}</span>
          </p>
          {opponent && (
            <p className="paanch-label-sm" style={{ color: "#9ca3b8" }}>
              {you.rematchReady && opponent.rematchReady
                ? "Starting rematch…"
                : you.rematchReady
                  ? "Waiting for opponent to accept the rematch…"
                  : opponent.rematchReady
                    ? "Opponent wants a rematch"
                    : ""}
            </p>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-center gap-3 mt-1">
        {finished && opponent && !you.rematchReady && (
          <button onClick={handleRequestRematch} className="paanch-primary-btn inline-flex items-center justify-center h-12 px-6 rounded-full paanch-label-lg shadow-lg active:scale-95 transition-transform">
            Rematch
          </button>
        )}
        <button onClick={handleEndGame} className="paanch-surface-high inline-flex items-center justify-center h-12 px-6 rounded-full paanch-label-lg text-[#f3f4f8] active:scale-95 transition-transform">
          End game
        </button>
      </div>
    </main>
  );
}

function PaanchStatusStrip({
  view,
  youWon,
  youLost,
  countdownSecondsLeft,
}: {
  view: PaanchRoomView;
  youWon: boolean;
  youLost: boolean;
  countdownSecondsLeft: number | null;
}) {
  let text: string;
  let badge: string;
  let accent = "#f6c344";

  const opponent = view.opponents[0];

  if (view.status === "waiting") {
    text = "Waiting for another player…";
    badge = "···";
    accent = "#9ca3b8";
  } else if (view.status === "won") {
    badge = youWon ? "WIN" : youLost ? "LOSS" : "—";
    text = youWon ? "You won!" : youLost ? "You lost" : "Game over";
    accent = youWon ? "#34d399" : youLost ? "#fb7185" : "#f3f4f8";
  } else if (view.status === "draw") {
    badge = "=";
    text = "It's a draw — both out of tries";
    accent = "#f3f4f8";
  } else if (view.status === "abandoned") {
    badge = youWon ? "WIN" : "LOSS";
    text = youWon ? "Opponent left — you win!" : "You left the match";
    accent = youWon ? "#34d399" : "#fb7185";
  } else if (countdownSecondsLeft !== null) {
    badge = String(countdownSecondsLeft);
    text = "Get ready…";
    accent = "#f6c344";
  } else if (opponent && !opponent.online) {
    badge = "!";
    text = opponent.disconnectedForMs !== null ? `Opponent disconnected — forfeits in ${Math.max(0, Math.ceil((view.disconnectGraceMs - opponent.disconnectedForMs) / 1000))}s` : "Opponent disconnected";
    accent = "#fb7185";
  } else {
    badge = "GO";
    text = "Guess the word — first correct answer wins";
    accent = "#f6c344";
  }

  return (
    <div className="paanch-strip w-full max-w-sm rounded-2xl px-4 py-3 flex items-center justify-between gap-3 relative overflow-hidden">
      <span className="absolute left-0 top-0 bottom-0 w-1" style={{ background: accent }} aria-hidden="true" />
      <div className="flex items-center gap-3 pl-2 min-w-0">
        <div className="paanch-strip-badge paanch-mono px-2.5 py-1 rounded-lg shrink-0" style={{ color: accent }}>
          {badge}
        </div>
        <span className="paanch-title text-[#f3f4f8] truncate">{text}</span>
      </div>
    </div>
  );
}
