"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { getJson, postJson } from "@/lib/client/api";
import { buildGroupUpdateText } from "@/lib/groupUpdateText";
import CoreCanvas from "@/components/CoreCanvas";
import type { GroupView } from "@/lib/engine/view";

interface StatusResponse {
  view: GroupView;
  yourPlayerId: string | null;
}

export default function GroupHomeClient({ groupId }: { groupId: string }) {
  const router = useRouter();
  const [data, setData] = useState<StatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [taking, setTaking] = useState(false);
  const [copied, setCopied] = useState(false);
  const [countdownMs, setCountdownMs] = useState<number | null>(null);
  const prevState = useRef<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const res = await getJson<StatusResponse>(`/api/groups/${groupId}`);
      setData(res);
      setCountdownMs(res.view.msToMidnight);

      if (res.view.core.isYou) {
        if (res.view.core.state === "held" && prevState.current !== "held_navigated") {
          prevState.current = "held_navigated";
          router.push(`/group/${groupId}/hold`);
          return;
        }
        if (res.view.core.state === "waiting_to_pass") {
          router.push(`/group/${groupId}/safe`);
          return;
        }
      }
      prevState.current = res.view.core.state;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load group");
    }
  }, [groupId, router]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional: fetch on mount, then poll the server for live game state
    refresh();
    const id = setInterval(refresh, 2500);
    return () => clearInterval(id);
  }, [refresh]);

  useEffect(() => {
    const id = setInterval(() => setCountdownMs((ms) => (ms === null ? null : Math.max(0, ms - 1000))), 1000);
    return () => clearInterval(id);
  }, []);

  async function handleTake() {
    setTaking(true);
    setError(null);
    try {
      await postJson(`/api/groups/${groupId}/take`, {});
      router.push(`/group/${groupId}/hold`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not take the core");
      setTaking(false);
    }
  }

  async function handleCopyUpdate() {
    if (!data) return;
    await navigator.clipboard.writeText(buildGroupUpdateText(data.view));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  if (!data) {
    return <main className="flex-1 flex items-center justify-center text-white/60">Loading…</main>;
  }

  const { view, yourPlayerId } = data;
  const canTake = view.core.state === "free" && yourPlayerId !== null;

  return (
    <main className="flex-1 flex flex-col items-center px-6 py-10 gap-6 text-center">
      <div>
        <p className="text-white/50 text-sm uppercase tracking-widest">
          {view.name} · {view.area}
        </p>
        <h1 className="text-6xl font-bold mt-2">Day {view.streakDay}</h1>
      </div>

      <CoreCanvas heat={view.core.heatHint} size={160} />

      <div className="text-white/70">
        {view.core.state === "free" && "The core is free. Someone should take it."}
        {view.core.state === "held" && `${view.core.holderNickname ?? "Someone"} is holding the core.`}
        {view.core.state === "waiting_to_pass" && `${view.core.holderNickname ?? "Someone"} is about to pass it.`}
        {view.core.state === "sent" && "The core is on its way to someone."}
        {view.core.state === "melted" && "The core just melted. It'll be back soon."}
      </div>

      <div className="flex flex-col gap-1 text-sm">
        <p className="text-white/60">
          {view.morePeopleNeeded > 0
            ? `${view.morePeopleNeeded} more ${view.morePeopleNeeded === 1 ? "person" : "people"} needed before midnight`
            : "Today's target is met"}{" "}
          <span className="text-white/30">
            ({view.distinctPlayersToday}/{view.requiredPlayersToday})
          </span>
        </p>
        <p className="text-white/40">{countdownMs !== null ? formatCountdown(countdownMs) : ""} to midnight</p>
      </div>

      {view.shieldAvailable && <p className="text-sky-400 text-sm">Shield ready 🛡</p>}

      {canTake && (
        <button
          onClick={handleTake}
          disabled={taking}
          className="bg-orange-600 rounded-full px-10 py-5 text-xl font-bold disabled:opacity-50"
        >
          {taking ? "Taking…" : "Take it"}
        </button>
      )}

      {!yourPlayerId && (
        <p className="text-white/50 text-sm">You&apos;re viewing as a visitor. Join via an invite link to play.</p>
      )}

      {error && <p className="text-red-400 text-sm">{error}</p>}

      {view.recentPasses.length > 0 && (
        <section className="w-full max-w-sm text-left">
          <h2 className="text-white/40 text-xs uppercase tracking-widest mb-2">Recent passes</h2>
          <ul className="flex flex-col gap-1">
            {view.recentPasses.map((p, i) => (
              <li key={`${p.at}-${i}`} className="flex justify-between text-sm text-white/60 bg-white/5 rounded px-3 py-2">
                <span>
                  {p.nickname} · {p.area}
                </span>
                <span className="text-white/30">{p.outcome}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="flex flex-wrap justify-center gap-2 text-sm mt-2">
        <button onClick={handleCopyUpdate} className="bg-white/10 rounded-full px-4 py-2">
          {copied ? "Copied!" : "Copy group update"}
        </button>
        <Link href={`/group/${groupId}/leaderboard`} className="bg-white/10 rounded-full px-4 py-2">
          Leaderboard
        </Link>
        <Link href={`/group/${groupId}/trail`} className="bg-white/10 rounded-full px-4 py-2">
          Trail
        </Link>
        <Link href="/how-to-play" className="bg-white/10 rounded-full px-4 py-2">
          How to play
        </Link>
        <Link href="/privacy" className="bg-white/10 rounded-full px-4 py-2">
          Privacy
        </Link>
        <Link href="/games" className="bg-white/10 rounded-full px-4 py-2">
          Switch game
        </Link>
      </div>
    </main>
  );
}

function formatCountdown(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  return `${hours}h ${minutes}m`;
}

