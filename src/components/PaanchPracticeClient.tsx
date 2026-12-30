"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { getJson, postJson } from "@/lib/client/api";
import { PAANCH_GUESS_WORDS } from "@/lib/words/paanchGuesses";
import { PaanchOwnBoard, PaanchKeyboard, deriveLetterStatus, PAANCH_WORD_LENGTH } from "@/components/paanch/PaanchBoardUI";
import type { PaanchGuessEntry } from "@/types/domain";

interface PracticeView {
  guesses: PaanchGuessEntry[];
  finished: boolean;
  maxTries: number;
  secretWord: string | null;
}

const GUESS_WORD_SET = new Set(PAANCH_GUESS_WORDS);

export default function PaanchPracticeClient() {
  const [view, setView] = useState<PracticeView | null>(null);
  const [typing, setTyping] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [shaking, setShaking] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    getJson<{ view: PracticeView | null }>("/api/paanch/practice")
      .then((res) => {
        setView(res.view);
        setLoaded(true);
        if (!res.view) startNew();
      })
      .catch(() => setLoaded(true));
  }, []);

  async function startNew() {
    setError(null);
    setTyping("");
    try {
      const res = await postJson<{ view: PracticeView }>("/api/paanch/practice", {});
      setView(res.view);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't start a practice game");
    }
  }

  const canType = !!view && !view.finished;

  const submit = useCallback(
    async (word: string) => {
      if (!GUESS_WORD_SET.has(word)) {
        setShaking(true);
        setError("Not in word list");
        setTimeout(() => setShaking(false), 400);
        return;
      }
      setError(null);
      setTyping("");
      try {
        const res = await postJson<{ view: PracticeView }>("/api/paanch/practice/guess", { word });
        setView(res.view);
      } catch (err) {
        setTyping(word);
        setError(err instanceof Error ? err.message : "Couldn't submit that guess");
      }
    },
    [],
  );

  const handleKey = useCallback((letter: string) => {
    if (!canType) return;
    setTyping((t) => (t.length < PAANCH_WORD_LENGTH ? t + letter : t));
  }, [canType]);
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
    submit(typing);
  }, [canType, typing, submit]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (!canType) return;
      if (e.key === "Enter") handleEnter();
      else if (e.key === "Backspace") handleBackspace();
      else if (/^[a-zA-Z]$/.test(e.key)) handleKey(e.key.toLowerCase());
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [canType, handleEnter, handleBackspace, handleKey]);

  if (!loaded || !view) {
    return <main className="paanch-page paanch-body flex-1 flex items-center justify-center text-[#9ca3b8]">Loading…</main>;
  }

  const letterStatus = deriveLetterStatus(view.guesses);

  return (
    <main className="paanch-page paanch-body flex-1 flex flex-col items-center px-4 py-6 gap-4">
      <header className="w-full max-w-sm flex items-center justify-center gap-2">
        <h1 className="paanch-display">Paanch — Practice</h1>
      </header>

      <div className="paanch-strip w-full max-w-sm rounded-2xl px-4 py-3 text-center">
        <span className="paanch-label-lg">{view.finished ? "Round over" : "Solo — no points, just practice"}</span>
      </div>

      <div className={shaking ? "paanch-shake" : ""}>
        <PaanchOwnBoard guesses={view.guesses} typing={typing} maxTries={view.maxTries} finished={view.finished} />
      </div>

      {error && <p className="paanch-error text-sm">{error}</p>}

      {!view.finished && <PaanchKeyboard onKey={handleKey} onEnter={handleEnter} onBackspace={handleBackspace} letterStatus={letterStatus} disabled={!canType} />}

      {view.finished && (
        <p className="paanch-label-lg">
          The word was <span className="paanch-mono uppercase">{view.secretWord}</span>
        </p>
      )}

      <div className="flex flex-wrap items-center justify-center gap-3 mt-1">
        {view.finished && (
          <button onClick={startNew} className="paanch-primary-btn inline-flex items-center justify-center h-12 px-6 rounded-full paanch-label-lg shadow-lg active:scale-95 transition-transform">
            Play again
          </button>
        )}
        <Link href="/games" className="paanch-surface-high inline-flex items-center justify-center h-12 px-6 rounded-full paanch-label-lg text-[#f3f4f8] active:scale-95 transition-transform">
          Back to games
        </Link>
      </div>
    </main>
  );
}
