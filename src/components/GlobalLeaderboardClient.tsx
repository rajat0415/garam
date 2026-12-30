"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getJson, postJson } from "@/lib/client/api";
import { loadArea, saveArea } from "@/lib/client/identity";
import { resolveCurrentArea } from "@/lib/client/geolocation";
import type { GlobalLeaderboard, LeaderboardRow } from "@/lib/engine/globalLeaderboard";

type Tab = "overall" | "garam" | "connect4" | "jodi" | "paanch";

const TABS: Array<{ key: Tab; label: string }> = [
  { key: "overall", label: "Overall" },
  { key: "garam", label: "GARAM" },
  { key: "connect4", label: "Connect 4" },
  { key: "jodi", label: "Jodi" },
  { key: "paanch", label: "Paanch" },
];

function friendlyError(message: string): string {
  return message || "Couldn't detect your location";
}

export default function GlobalLeaderboardClient() {
  const [data, setData] = useState<GlobalLeaderboard | null>(null);
  const [tab, setTab] = useState<Tab>("overall");
  const [nearby, setNearby] = useState(false);
  const [resolvingLocation, setResolvingLocation] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getJson<GlobalLeaderboard>("/api/leaderboard").then(setData);
  }, []);

  async function showNearby() {
    setError(null);
    try {
      let area = loadArea();
      if (!area) {
        setResolvingLocation(true);
        area = await resolveCurrentArea();
        saveArea(area);
      }
      const result = await postJson<GlobalLeaderboard>("/api/leaderboard/nearby", { area });
      setData(result);
      setNearby(true);
    } catch (err) {
      setError(friendlyError(err instanceof Error ? err.message : ""));
    } finally {
      setResolvingLocation(false);
    }
  }

  async function showOverall() {
    setNearby(false);
    setError(null);
    getJson<GlobalLeaderboard>("/api/leaderboard").then(setData);
  }

  function rankColorClass(i: number): string {
    return i === 0 ? "lb-rank-1" : i === 1 ? "lb-rank-2" : "lb-rank-rest";
  }

  return (
    <main className="lb-page lb-body min-h-screen w-full flex flex-col items-center justify-center px-6 py-12">
      <section className="w-full max-w-xl flex flex-col items-center gap-6">
        <div className="flex flex-col items-center gap-2 text-center">
          <div className="lb-emblem w-11 h-11 rounded-2xl flex items-center justify-center" aria-hidden="true">
            <span className="material-symbols-outlined text-[22px]" style={{ fontVariationSettings: "'FILL' 1" }}>
              emoji_events
            </span>
          </div>
          <h1 className="lb-display">Leaderboard</h1>
          <p className="lb-label-sm" style={{ color: "#9ca3b8" }}>
            {nearby ? "Top players near you." : "Top players, everywhere."}
          </p>
        </div>

        <div role="tablist" aria-label="Leaderboard scope" className="lb-tab-bar inline-flex items-center gap-1 p-1 rounded-full">
          <button
            type="button"
            role="tab"
            aria-selected={!nearby}
            onClick={showOverall}
            className={`px-4 py-2 rounded-full lb-label-sm transition-colors duration-150 cursor-pointer ${
              !nearby ? "lb-tab-active" : "lb-tab-inactive"
            }`}
          >
            Overall
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={nearby}
            onClick={showNearby}
            disabled={resolvingLocation}
            className={`px-4 py-2 rounded-full lb-label-sm transition-colors duration-150 cursor-pointer ${
              nearby ? "lb-tab-active" : "lb-tab-inactive"
            }`}
          >
            {resolvingLocation ? "Finding your area…" : "Nearby"}
          </button>
        </div>
        {error && <p className="lb-error lb-label-sm text-center">{error}</p>}

        <div role="tablist" aria-label="Leaderboard categories" className="lb-tab-bar inline-flex items-center gap-1 p-1 rounded-full">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={tab === t.key}
              onClick={() => setTab(t.key)}
              className={`px-4 py-2 rounded-full lb-label-sm transition-colors duration-150 cursor-pointer ${
                tab === t.key ? "lb-tab-active" : "lb-tab-inactive"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="w-full flex flex-col gap-2">
          {!data && (
            <p className="lb-label-sm text-center" style={{ color: "#9ca3b8" }}>
              Loading…
            </p>
          )}
          {data && data[tab].length === 0 && (
            <p className="lb-label-sm text-center" style={{ color: "#9ca3b8" }}>
              No one has scored here yet.
            </p>
          )}
          {data &&
            data[tab].map((row: LeaderboardRow, i: number) => (
              <div
                key={`${row.nickname}-${i}`}
                className="lb-row rounded-full px-6 py-3 flex items-center justify-between gap-4"
              >
                <div className="flex items-center gap-4 min-w-0">
                  <span className={`lb-mono w-4 tabular-nums ${rankColorClass(i)}`}>{i + 1}</span>
                  <span className="lb-title truncate">{row.nickname}</span>
                </div>
                <span className={`lb-mono shrink-0 tabular-nums ${rankColorClass(i)}`}>{row.points}</span>
              </div>
            ))}
        </div>

        <Link
          href="/games"
          className="lb-back-btn h-11 px-6 rounded-full inline-flex items-center gap-2 transition-colors duration-150"
        >
          <span className="material-symbols-outlined lb-title" aria-hidden="true">
            arrow_back
          </span>
          <span className="lb-label-lg">Back to games</span>
        </Link>
      </section>
    </main>
  );
}
