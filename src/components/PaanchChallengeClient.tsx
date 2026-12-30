"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { getJson, postJson } from "@/lib/client/api";

interface Preview {
  gameId: string;
  fromNickname: string;
  full: boolean;
}

export default function PaanchChallengeClient({ token }: { token: string }) {
  const router = useRouter();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getJson<Preview>(`/api/paanch/challenge/${token}`)
      .then(setPreview)
      .catch(() => setNotFound(true));
  }, [token]);

  async function handlePlay() {
    setJoining(true);
    setError(null);
    try {
      const result = await postJson<{ gameId: string }>(`/api/paanch/challenge/${token}/accept`, {});
      router.push(`/paanch/${result.gameId}`);
    } catch (err) {
      setJoining(false);
      const message = err instanceof Error ? err.message : "";
      setError(
        message === "own_challenge"
          ? "That&apos;s your own challenge link."
          : message === "match_full"
            ? "This match is full."
            : message === "not_signed_in"
              ? "Sign in first to play."
              : "Couldn't join this match",
      );
    }
  }

  if (notFound) {
    return (
      <main className="paanch-page paanch-body flex-1 flex flex-col items-center justify-center px-6 gap-4 text-center">
        <p className="paanch-label-lg">This challenge link isn&apos;t valid anymore.</p>
        <Link href="/games" className="paanch-primary-btn inline-flex items-center justify-center h-12 px-6 rounded-full paanch-label-lg">
          Back to games
        </Link>
      </main>
    );
  }

  if (!preview) {
    return <main className="paanch-page paanch-body flex-1 flex items-center justify-center text-[#9ca3b8]">Loading…</main>;
  }

  return (
    <main className="paanch-page paanch-body flex-1 flex flex-col items-center justify-center px-6 gap-5 text-center">
      <h1 className="paanch-display">Paanch</h1>
      <p className="paanch-label-lg">
        {preview.fromNickname} is challenging you to a race — guess the same 5-letter word first.
      </p>
      {preview.full ? (
        <p className="paanch-error">Match is full.</p>
      ) : (
        <button
          onClick={handlePlay}
          disabled={joining}
          className="paanch-primary-btn inline-flex items-center justify-center h-12 px-8 rounded-full paanch-label-lg shadow-lg active:scale-95 transition-transform disabled:opacity-50"
        >
          {joining ? "Joining…" : "Play"}
        </button>
      )}
      {error && <p className="paanch-error text-sm">{error}</p>}
    </main>
  );
}
