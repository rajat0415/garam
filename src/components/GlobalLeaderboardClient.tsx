"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getJson } from "@/lib/client/api";
import type { GlobalLeaderboard, LeaderboardRow } from "@/lib/engine/globalLeaderboard";

type Tab = "overall" | "garam" | "connect4" | "jodi";

const TABS: Array<{ key: Tab; label: string }> = [
  { key: "overall", label: "Overall" },
  { key: "garam", label: "GARAM" },
  { key: "connect4", label: "Connect 4" },
  { key: "jodi", label: "Jodi" },
];

export default function GlobalLeaderboardClient() {
  const [data, setData] = useState<GlobalLeaderboard | null>(null);
  const [tab, setTab] = useState<Tab>("overall");

  useEffect(() => {
    getJson<GlobalLeaderboard>("/api/leaderboard").then(setData);
  }, []);

  return (
    <main className="flex-1 flex flex-col items-center px-6 py-12 gap-6">
      <div className="text-center">
        <h1 className="text-3xl font-bold">Leaderboard</h1>
        <p className="text-white/50 mt-1 text-sm">Top players, all areas combined.</p>
      </div>

      <div className="flex gap-2 bg-white/5 rounded-full p-1">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`px-4 py-1.5 rounded-full text-sm font-semibold transition ${
              tab === t.key ? "bg-orange-600" : "text-white/50"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="w-full max-w-sm flex flex-col gap-2">
        {!data && <p className="text-white/40 text-sm text-center">Loading…</p>}
        {data && data[tab].length === 0 && (
          <p className="text-white/40 text-sm text-center">No one has scored here yet.</p>
        )}
        {data &&
          data[tab].map((row: LeaderboardRow, i: number) => (
            <div
              key={`${row.nickname}-${i}`}
              className="flex items-center justify-between bg-white/5 rounded-xl px-4 py-3"
            >
              <div className="flex items-center gap-3">
                <span className="text-white/40 text-sm w-5 text-right">{i + 1}</span>
                <span className="font-semibold">{row.nickname}</span>
              </div>
              <span className="text-orange-400 font-bold">{row.points}</span>
            </div>
          ))}
      </div>

      <Link href="/games" className="text-white/40 text-xs underline">
        Back to games
      </Link>
    </main>
  );
}
