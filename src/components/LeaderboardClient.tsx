"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getJson } from "@/lib/client/api";
import type { LeaderboardView } from "@/lib/engine/leaderboard";

export default function LeaderboardClient({ groupId }: { groupId: string }) {
  const [data, setData] = useState<LeaderboardView | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getJson<{ leaderboard: LeaderboardView }>(`/api/groups/${groupId}/leaderboard`)
      .then((res) => setData(res.leaderboard))
      .catch((err) => setError(err instanceof Error ? err.message : "Could not load leaderboard"));
  }, [groupId]);

  return (
    <main className="flex-1 flex flex-col items-center px-6 py-12 gap-8 max-w-md mx-auto w-full">
      <h1 className="text-4xl font-bold">This week</h1>

      {error && <p className="text-red-400 text-sm">{error}</p>}

      {data && (
        <>
          <section className="w-full">
            <h2 className="text-white/50 text-sm uppercase tracking-widest mb-3">Points saved</h2>
            {data.points.length === 0 ? (
              <p className="text-white/40">Nobody&apos;s saved any points yet this week.</p>
            ) : (
              <ol className="flex flex-col gap-2">
                {data.points.map((entry, i) => (
                  <li key={entry.playerId} className="flex justify-between bg-white/5 rounded-lg px-4 py-3">
                    <span>
                      {i + 1}. {entry.nickname}
                    </span>
                    <span className="font-bold tabular-nums">{entry.points}</span>
                  </li>
                ))}
              </ol>
            )}
          </section>

          <section className="w-full">
            <h2 className="text-white/50 text-sm uppercase tracking-widest mb-3">Longest safe hold</h2>
            {data.longestSafeHold ? (
              <p className="bg-white/5 rounded-lg px-4 py-3">
                {data.longestSafeHold.nickname} — {data.longestSafeHold.heldSeconds.toFixed(1)}s
              </p>
            ) : (
              <p className="text-white/40">No safe holds yet this week.</p>
            )}
          </section>

          <section className="w-full">
            <h2 className="text-white/50 text-sm uppercase tracking-widest mb-3">Melted it</h2>
            {data.meltedIt.length === 0 ? (
              <p className="text-white/40">Nobody&apos;s melted it this week.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {data.meltedIt.map((entry) => (
                  <li key={entry.nickname} className="flex justify-between bg-red-950/40 rounded-lg px-4 py-3">
                    <span>{entry.nickname}</span>
                    <span className="font-bold tabular-nums">{entry.count}×</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      <Link href={`/group/${groupId}`} className="bg-white/10 rounded-full px-8 py-4 font-semibold">
        Back to the group
      </Link>
    </main>
  );
}
