"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getJson } from "@/lib/client/api";
import type { LeaderboardView } from "@/lib/engine/leaderboard";

export default function LeaderboardClient({ groupId }: { groupId: string }) {
  const [leaderboard, setLeaderboard] = useState<LeaderboardView | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getJson<{ leaderboard: LeaderboardView }>(`/api/groups/${groupId}/leaderboard`)
      .then((res) => setLeaderboard(res.leaderboard))
      .catch((err) => setError(err instanceof Error ? err.message : "Couldn't load the leaderboard"));
  }, [groupId]);

  if (error) {
    return <main className="flex-1 flex items-center justify-center px-6 text-center text-white/60">{error}</main>;
  }

  if (!leaderboard) {
    return <main className="flex-1 flex items-center justify-center text-white/60">Loading…</main>;
  }

  return (
    <main className="flex-1 flex flex-col items-center px-6 py-12 gap-6">
      <div className="text-center">
        <h1 className="text-3xl font-bold">This week&apos;s leaderboard</h1>
        <p className="text-white/50 mt-1 text-sm">Points saved since Monday.</p>
      </div>

      <div className="w-full max-w-sm flex flex-col gap-2">
        {leaderboard.points.length === 0 && (
          <p className="text-white/40 text-sm text-center">No one has saved points yet this week.</p>
        )}
        {leaderboard.points.map((entry, i) => (
          <div
            key={entry.playerId}
            className="flex items-center justify-between bg-white/5 rounded-xl px-4 py-3"
          >
            <div className="flex items-center gap-3">
              <span className="text-white/40 text-sm w-5 text-right">{i + 1}</span>
              <span className="font-semibold">{entry.nickname}</span>
            </div>
            <span className="text-orange-400 font-bold">{entry.points}</span>
          </div>
        ))}
      </div>

      {leaderboard.longestSafeHold && (
        <div className="w-full max-w-sm bg-white/5 rounded-xl px-4 py-3 text-center">
          <div className="text-white/40 text-xs uppercase tracking-widest">Longest safe hold</div>
          <div className="font-semibold mt-1">
            {leaderboard.longestSafeHold.nickname} · {Math.round(leaderboard.longestSafeHold.heldSeconds)}s
          </div>
        </div>
      )}

      {leaderboard.meltedIt.length > 0 && (
        <div className="w-full max-w-sm bg-white/5 rounded-xl px-4 py-3">
          <div className="text-white/40 text-xs uppercase tracking-widest text-center mb-2">Melted it</div>
          <div className="flex flex-col gap-1">
            {leaderboard.meltedIt.map((entry) => (
              <div key={entry.nickname} className="flex items-center justify-between text-sm">
                <span>{entry.nickname}</span>
                <span className="text-white/50">{entry.count}×</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <Link href={`/group/${groupId}`} className="text-white/40 text-xs underline">
        Back to group
      </Link>
    </main>
  );
}
