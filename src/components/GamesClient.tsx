"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { postJson } from "@/lib/client/api";
import { loadIdentity, type Identity } from "@/lib/client/identity";
import LogoutButton from "@/components/LogoutButton";

type GameKey = "garam" | "connect4";

function readIdentity(): Identity | null {
  if (typeof window === "undefined") return null;
  return loadIdentity();
}

function friendlyError(message: string, fallback: string): string {
  if (message === "nickname_taken") {
    return "Someone in this area is already using that nickname -- go back and pick another.";
  }
  return message || fallback;
}

export default function GamesClient() {
  const router = useRouter();
  const [identity] = useState<Identity | null>(readIdentity);
  const [entering, setEntering] = useState<GameKey | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!identity) router.replace("/");
  }, [identity, router]);

  async function enterGaram() {
    if (!identity) return;
    setEntering("garam");
    setError(null);
    try {
      const result = await postJson<{ groupId: string }>("/api/groups/join", identity);
      router.push(`/group/${result.groupId}`);
    } catch (err) {
      setError(friendlyError(err instanceof Error ? err.message : "", "Couldn't join GARAM"));
      setEntering(null);
    }
  }

  async function enterConnect4() {
    if (!identity) return;
    setEntering("connect4");
    setError(null);
    try {
      const result = await postJson<{ gameId: string }>("/api/connect4/enter", identity);
      router.push(`/c4/${result.gameId}`);
    } catch (err) {
      setError(friendlyError(err instanceof Error ? err.message : "", "Couldn't join Connect 4"));
      setEntering(null);
    }
  }

  if (!identity) return null;

  return (
    <main className="flex-1 flex flex-col items-center justify-center px-6 py-12 gap-8 relative">
      <LogoutButton className="absolute top-4 right-4 bg-white/10 rounded-full px-3 py-1.5 text-xs text-white/60 disabled:opacity-50" />

      <div className="text-center">
        <h1 className="text-3xl font-bold">Pick a game</h1>
        <p className="text-white/50 mt-1 text-sm">
          {identity.nickname} · {identity.area}
        </p>
      </div>

      <div className="w-full max-w-sm flex flex-col gap-4">
        <button
          onClick={enterGaram}
          disabled={entering !== null}
          className="text-left bg-white/5 hover:bg-white/10 border border-white/10 rounded-2xl px-5 py-5 disabled:opacity-50 transition"
        >
          <div className="text-xl font-bold">GARAM</div>
          <div className="text-white/50 text-sm mt-1">
            Keep the core alive with your whole area. Pass it before it melts.
          </div>
          {entering === "garam" && <div className="text-orange-500 text-xs mt-2">Joining…</div>}
        </button>

        <button
          onClick={enterConnect4}
          disabled={entering !== null}
          className="text-left bg-white/5 hover:bg-white/10 border border-white/10 rounded-2xl px-5 py-5 disabled:opacity-50 transition"
        >
          <div className="text-xl font-bold">Connect 4</div>
          <div className="text-white/50 text-sm mt-1">1-on-1 against another player near you. Four in a row wins.</div>
          {entering === "connect4" && <div className="text-orange-500 text-xs mt-2">Matching you up…</div>}
        </button>
      </div>

      {error && (
        <div className="text-center max-w-sm">
          <p className="text-red-400 text-sm">{error}</p>
          <Link href="/" className="text-white/40 text-xs underline mt-1 inline-block">
            Change nickname
          </Link>
        </div>
      )}
    </main>
  );
}
