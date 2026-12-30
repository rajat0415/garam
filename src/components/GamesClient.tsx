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

type GameKey = "garam" | "connect4" | "jodi" | "paanch";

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
  const [challengeBusy, setChallengeBusy] = useState(false);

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

  async function enterJodi() {
    setEntering("jodi");
    setError(null);
    try {
      const result = await postJson<{ gameId: string }>("/api/jodi/enter", {});
      router.push(`/jodi/${result.gameId}`);
    } catch (err) {
      setError(friendlyError(err instanceof Error ? err.message : "", "Couldn't join Jodi"));
      setEntering(null);
    }
  }

  async function enterPaanch() {
    setEntering("paanch");
    setError(null);
    try {
      // Paanch is area-matched, same lazy resolution as GARAM (see "Location").
      let area = loadArea();
      if (!area) {
        setResolvingLocation(true);
        area = await resolveCurrentArea();
        saveArea(area);
        setResolvingLocation(false);
      }
      const result = await postJson<{ gameId: string }>("/api/paanch/enter", { area });
      router.push(`/paanch/${result.gameId}`);
    } catch (err) {
      setResolvingLocation(false);
      setError(friendlyError(err instanceof Error ? err.message : "", "Couldn't join Paanch"));
      setEntering(null);
    }
  }

  async function handleChallengeFriend() {
    setChallengeBusy(true);
    setError(null);
    try {
      const result = await postJson<{ token: string }>("/api/paanch/challenge", {});
      const url = `${window.location.origin}/paanch/challenge/${result.token}`;
      const shareData = { title: "GARAM", text: "Race me to guess the word first — Paanch:", url };
      if (navigator.share) {
        try {
          await navigator.share(shareData);
        } catch {
          // user cancelled the native share sheet
        }
      } else {
        window.open(`https://wa.me/?text=${encodeURIComponent(`Race me to guess the word first — Paanch: ${url}`)}`, "_blank");
      }
    } catch (err) {
      setError(friendlyError(err instanceof Error ? err.message : "", "Couldn't create a challenge link"));
    } finally {
      setChallengeBusy(false);
    }
  }

  if (!loaded || !profile) return null;

  return (
    <main className="games-page games-body min-h-screen w-full flex flex-col justify-between px-6 py-6">
      <header className="w-full max-w-lg mx-auto flex items-center justify-end gap-2">
        <button
          onClick={() => setShowProfile(true)}
          className="games-pill games-label-lg w-9 h-9 rounded-full flex items-center justify-center cursor-pointer"
          aria-label="Profile"
        >
          {profile.nickname.slice(0, 1).toUpperCase()}
        </button>
        <LogoutButton className="games-pill-ghost games-label-sm h-9 px-4 rounded-full flex items-center cursor-pointer disabled:opacity-50" />
      </header>

      <section className="w-full max-w-lg mx-auto flex flex-col items-center gap-6 my-auto py-6">
        <div className="flex flex-col items-center gap-2 text-center">
          <h1 className="games-display">Pick a game</h1>
          <div className="games-status-pill inline-flex items-center gap-2 px-4 py-1 rounded-full">
            <span className="games-label-sm" style={{ color: "#9ca3b8" }}>
              {profile.nickname}
            </span>
            {onlineCount !== null && (
              <>
                <span style={{ color: "#2d3145" }} aria-hidden="true">
                  ·
                </span>
                <span className="games-label-sm games-accent-mint inline-flex items-center gap-1.5 tabular-nums">
                  <span className="w-2 h-2 rounded-full animate-pulse" style={{ background: "#34d399" }} aria-hidden="true" />
                  {onlineCount} online
                </span>
              </>
            )}
          </div>
        </div>

        <div className="w-full flex flex-col gap-4">
          <button
            onClick={enterGaram}
            disabled={entering !== null}
            className="games-card games-card-garam group w-full text-left rounded-[20px] p-6 flex items-start gap-4 cursor-pointer disabled:opacity-50 transition-colors duration-150"
          >
            <div className="games-icon-coral w-11 h-11 rounded-2xl flex items-center justify-center shrink-0" aria-hidden="true">
              <span className="material-symbols-outlined text-[22px]" style={{ fontVariationSettings: "'FILL' 1" }}>
                sports_esports
              </span>
            </div>
            <div className="flex-1 min-w-0 flex flex-col gap-1">
              <div className="flex items-center justify-between gap-2">
                <h2 className="games-title">GARAM</h2>
                <span className="material-symbols-outlined text-[18px] games-arrow transition-colors duration-150" aria-hidden="true">
                  arrow_forward
                </span>
              </div>
              <p className="games-body-md" style={{ color: "#9ca3b8" }}>
                Keep the core alive with your whole area. Pass it before it melts.
              </p>
              {entering === "garam" && (
                <div className="games-label-sm games-accent-coral">{resolvingLocation ? "Finding your area…" : "Joining…"}</div>
              )}
            </div>
          </button>

          <button
            onClick={enterConnect4}
            disabled={entering !== null}
            className="games-card games-card-connect4 group w-full text-left rounded-[20px] p-6 flex items-start gap-4 cursor-pointer disabled:opacity-50 transition-colors duration-150"
          >
            <div className="games-icon-sky w-11 h-11 rounded-2xl flex items-center justify-center shrink-0" aria-hidden="true">
              <div className="grid grid-cols-2 gap-1">
                <span className="w-2.5 h-2.5 rounded-full" style={{ background: "#ff7a59" }} />
                <span className="w-2.5 h-2.5 rounded-full" style={{ background: "#5cb8ff" }} />
                <span className="w-2.5 h-2.5 rounded-full" style={{ background: "#5cb8ff" }} />
                <span className="w-2.5 h-2.5 rounded-full" style={{ background: "#ff7a59" }} />
              </div>
            </div>
            <div className="flex-1 min-w-0 flex flex-col gap-1">
              <div className="flex items-center justify-between gap-2">
                <h2 className="games-title">Connect 4</h2>
                <span className="material-symbols-outlined text-[18px] games-arrow transition-colors duration-150" aria-hidden="true">
                  arrow_forward
                </span>
              </div>
              <p className="games-body-md" style={{ color: "#9ca3b8" }}>
                1-on-1 against another player. Four in a row wins.
              </p>
              {entering === "connect4" && <div className="games-label-sm games-accent-sky">Matching you up…</div>}
            </div>
          </button>

          <button
            onClick={() => enterJodi()}
            disabled={entering !== null}
            className="games-card games-card-jodi w-full text-left rounded-[20px] p-6 flex items-start gap-4 cursor-pointer disabled:opacity-50 transition-colors duration-150"
          >
            <div className="games-icon-mint w-11 h-11 rounded-2xl flex items-center justify-center shrink-0" aria-hidden="true">
              <span className="material-symbols-outlined text-[22px]" style={{ fontVariationSettings: "'FILL' 1" }}>
                style
              </span>
            </div>
            <div className="flex-1 min-w-0 flex flex-col gap-1">
              <div className="flex items-center justify-between gap-2">
                <h2 className="games-title">Jodi</h2>
                <span className="material-symbols-outlined text-[18px] games-arrow transition-colors duration-150" aria-hidden="true">
                  arrow_forward
                </span>
              </div>
              <p className="games-body-md" style={{ color: "#9ca3b8" }}>
                1-on-1 memory match. Find all 24 pairs — most matches wins.
              </p>
              {entering === "jodi" && <div className="games-label-sm games-accent-mint">Matching you up…</div>}
            </div>
          </button>

          <div
            role="button"
            tabIndex={0}
            onClick={() => entering === null && enterPaanch()}
            onKeyDown={(e) => {
              if ((e.key === "Enter" || e.key === " ") && entering === null) enterPaanch();
            }}
            aria-disabled={entering !== null}
            className="games-card games-card-paanch w-full text-left rounded-[20px] p-6 flex items-start gap-4 cursor-pointer disabled:opacity-50 transition-colors duration-150"
          >
            <div className="games-icon-amber w-11 h-11 rounded-2xl flex items-center justify-center shrink-0" aria-hidden="true">
              <span className="material-symbols-outlined text-[22px]" style={{ fontVariationSettings: "'FILL' 1" }}>
                bolt
              </span>
            </div>
            <div className="flex-1 min-w-0 flex flex-col gap-1">
              <div className="flex items-center justify-between gap-2">
                <h2 className="games-title">Paanch</h2>
                <span className="material-symbols-outlined text-[18px] games-arrow transition-colors duration-150" aria-hidden="true">
                  arrow_forward
                </span>
              </div>
              <p className="games-body-md" style={{ color: "#9ca3b8" }}>
                1-on-1 word race. Same secret word, no turns — first correct guess wins.
              </p>
              <div className="flex items-center gap-3 mt-0.5">
                {entering === "paanch" && (
                  <span className="games-label-sm games-accent-amber">{resolvingLocation ? "Finding your area…" : "Matching you up…"}</span>
                )}
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    handleChallengeFriend();
                  }}
                  disabled={challengeBusy || entering !== null}
                  className="games-label-sm games-accent-amber underline cursor-pointer disabled:opacity-50"
                >
                  {challengeBusy ? "Creating link…" : "Challenge a friend"}
                </button>
              </div>
            </div>
          </div>
        </div>

        <Link
          href="/leaderboard"
          className="games-pill-ghost games-label-lg inline-flex items-center gap-2 px-6 py-2 rounded-full cursor-pointer transition-colors duration-150"
        >
          <span className="material-symbols-outlined games-accent-coral text-[18px]" style={{ fontVariationSettings: "'FILL' 1" }} aria-hidden="true">
            emoji_events
          </span>
          Leaderboard
        </Link>

        {error && (
          <div className="text-center max-w-sm">
            <p className="games-error games-body-md">{error}</p>
            <Link href="/" className="games-label-sm underline mt-1 inline-block" style={{ color: "#9ca3b8" }}>
              Back to start
            </Link>
          </div>
        )}
      </section>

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
