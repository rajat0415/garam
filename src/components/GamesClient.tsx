"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { getJson, postJson } from "@/lib/client/api";
import { loadArea, saveArea } from "@/lib/client/identity";
import { resolveCurrentArea } from "@/lib/client/geolocation";
import { GARAM_CONFIG } from "@/lib/config";
import LogoutButton from "@/components/LogoutButton";
import ProfilePopup, { type PublicProfile } from "@/components/ProfilePopup";

type GameKey = "garam" | "connect4" | "jodi" | "jodi-bot";
type JodiBotDifficulty = "easy" | "medium" | "hard";

interface MeResponse {
  signedIn: boolean;
  needsNickname?: boolean;
  profile?: PublicProfile;
}

function friendlyError(message: string, fallback: string): string {
  if (message === "nickname_required" || message === "not_signed_in") {
    return "Please finish signing in first.";
  }
  return message || fallback;
}

export default function GamesClient() {
  const router = useRouter();
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [showProfile, setShowProfile] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [entering, setEntering] = useState<GameKey | null>(null);
  const [resolvingLocation, setResolvingLocation] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [onlineCount, setOnlineCount] = useState<number | null>(null);

  useEffect(() => {
    getJson<MeResponse>("/api/me")
      .then((me) => {
        if (!me.signedIn || me.needsNickname || !me.profile) {
          router.replace("/");
          return;
        }
        setProfile(me.profile);
        setLoaded(true);
      })
      .catch(() => router.replace("/"));
  }, [router]);

  useEffect(() => {
    if (!loaded) return;

    let cancelled = false;
    function poll() {
      getJson<{ online: number }>("/api/presence")
        .then((res) => {
          if (!cancelled) setOnlineCount(res.online);
        })
        .catch(() => {});
    }
    poll();
    const id = setInterval(poll, GARAM_CONFIG.platformPresence.pollMs);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [loaded]);

  async function enterGaram() {
    setEntering("garam");
    setError(null);
    try {
      // GARAM is the one game still matched by area -- location is asked for
      // right here, the first time someone actually opens GARAM, not before.
      let area = loadArea();
      if (!area) {
        setResolvingLocation(true);
        area = await resolveCurrentArea();
        saveArea(area);
        setResolvingLocation(false);
      }
      const result = await postJson<{ groupId: string }>("/api/groups/join", { area });
      router.push(`/group/${result.groupId}`);
    } catch (err) {
      setResolvingLocation(false);
      setError(friendlyError(err instanceof Error ? err.message : "", "Couldn't join GARAM"));
      setEntering(null);
    }
  }

  async function enterConnect4() {
    setEntering("connect4");
    setError(null);
    try {
      const result = await postJson<{ gameId: string }>("/api/connect4/enter", {});
      router.push(`/c4/${result.gameId}`);
    } catch (err) {
      setError(friendlyError(err instanceof Error ? err.message : "", "Couldn't join Connect 4"));
      setEntering(null);
    }
  }

  async function enterJodi(vsComputer?: JodiBotDifficulty) {
    setEntering(vsComputer ? "jodi-bot" : "jodi");
    setError(null);
    try {
      const result = await postJson<{ gameId: string }>("/api/jodi/enter", {
        vsComputer: Boolean(vsComputer),
        botDifficulty: vsComputer,
      });
      router.push(`/jodi/${result.gameId}`);
    } catch (err) {
      setError(friendlyError(err instanceof Error ? err.message : "", "Couldn't join Jodi"));
      setEntering(null);
    }
  }

  if (!loaded || !profile) return null;

  return (
    <main className="flex-1 flex flex-col items-center justify-center px-6 py-12 gap-8 relative">
      <div className="absolute top-4 right-4 flex items-center gap-2">
        <button
          onClick={() => setShowProfile(true)}
          className="bg-white/10 rounded-full w-8 h-8 flex items-center justify-center text-sm font-semibold"
          aria-label="Profile"
        >
          {profile.nickname.slice(0, 1).toUpperCase()}
        </button>
        <LogoutButton className="bg-white/10 rounded-full px-3 py-1.5 text-xs text-white/60 disabled:opacity-50" />
      </div>

      <div className="text-center">
        <h1 className="text-3xl font-bold">Pick a game</h1>
        <p className="text-white/50 mt-1 text-sm flex items-center justify-center gap-2">
          <span>{profile.nickname}</span>
          {onlineCount !== null && (
            <span className="inline-flex items-center gap-1.5 text-emerald-400/80">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              {onlineCount} online
            </span>
          )}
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
          {entering === "garam" && (
            <div className="text-orange-500 text-xs mt-2">{resolvingLocation ? "Finding your area…" : "Joining…"}</div>
          )}
        </button>

        <button
          onClick={enterConnect4}
          disabled={entering !== null}
          className="text-left bg-white/5 hover:bg-white/10 border border-white/10 rounded-2xl px-5 py-5 disabled:opacity-50 transition"
        >
          <div className="text-xl font-bold">Connect 4</div>
          <div className="text-white/50 text-sm mt-1">1-on-1 against another player. Four in a row wins.</div>
          {entering === "connect4" && <div className="text-orange-500 text-xs mt-2">Matching you up…</div>}
        </button>

        <div className="bg-white/5 border border-white/10 rounded-2xl px-5 py-5">
          <button onClick={() => enterJodi()} disabled={entering !== null} className="text-left w-full disabled:opacity-50">
            <div className="text-xl font-bold">Jodi</div>
            <div className="text-white/50 text-sm mt-1">1-on-1 memory match. Find all 24 pairs — most matches wins.</div>
            {entering === "jodi" && <div className="text-orange-500 text-xs mt-2">Matching you up…</div>}
          </button>
          <div className="flex items-center gap-2 mt-3 pt-3 border-t border-white/10">
            <span className="text-white/40 text-xs">Or play the computer:</span>
            {(["easy", "medium", "hard"] as const).map((level) => (
              <button
                key={level}
                onClick={() => enterJodi(level)}
                disabled={entering !== null}
                className="bg-white/10 hover:bg-white/15 rounded-full px-3 py-1 text-xs capitalize disabled:opacity-50"
              >
                {level}
              </button>
            ))}
          </div>
          {entering === "jodi-bot" && <div className="text-orange-500 text-xs mt-2">Setting up the board…</div>}
        </div>
      </div>

      <Link href="/leaderboard" className="text-white/40 text-xs underline">
        Leaderboard
      </Link>

      {error && (
        <div className="text-center max-w-sm">
          <p className="text-red-400 text-sm">{error}</p>
          <Link href="/" className="text-white/40 text-xs underline mt-1 inline-block">
            Back to start
          </Link>
        </div>
      )}

      {showProfile && (
        <ProfilePopup
          profile={profile}
          onClose={() => setShowProfile(false)}
          onRenamed={(nickname) => setProfile({ ...profile, nickname })}
        />
      )}
    </main>
  );
}
