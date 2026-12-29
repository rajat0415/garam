"use client";

import { useEffect, useState } from "react";
import type { AdminMetrics } from "@/lib/engine/adminMetrics";

const STORAGE_KEY = "garam_admin_secret";

function formatMs(ms: number | null): string {
  if (ms === null) return "—";
  const minutes = ms / 60000;
  if (minutes < 60) return `${minutes.toFixed(1)}m`;
  return `${(minutes / 60).toFixed(1)}h`;
}

function formatPct(fraction: number): string {
  return `${(fraction * 100).toFixed(0)}%`;
}

function readStoredSecret(): string {
  if (typeof window === "undefined") return "";
  return window.sessionStorage.getItem(STORAGE_KEY) ?? "";
}

export default function AdminClient() {
  const [secret, setSecret] = useState(readStoredSecret);
  const [metrics, setMetrics] = useState<AdminMetrics | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (secret) void load(secret);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once on mount only, with whatever secret was stored
  }, []);

  async function load(candidate: string) {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/metrics", { headers: { "x-admin-secret": candidate } });
      if (!res.ok) {
        throw new Error(res.status === 401 ? "Wrong secret" : `Request failed (${res.status})`);
      }
      const data = (await res.json()) as AdminMetrics;
      setMetrics(data);
      window.sessionStorage.setItem(STORAGE_KEY, candidate);
    } catch (err) {
      setMetrics(null);
      window.sessionStorage.removeItem(STORAGE_KEY);
      setError(err instanceof Error ? err.message : "Failed to load");
    } finally {
      setLoading(false);
    }
  }

  if (!metrics) {
    return (
      <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-4 px-6">
        <h1 className="text-2xl font-black">GARAM admin</h1>
        <p className="text-sm text-white/60">Enter the admin secret to view metrics.</p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void load(secret);
          }}
          className="flex flex-col gap-3"
        >
          <input
            type="password"
            value={secret}
            onChange={(e) => setSecret(e.target.value)}
            placeholder="Admin secret"
            className="rounded-lg border border-white/20 bg-white/5 px-4 py-3 text-white outline-none focus:border-orange-500"
            autoFocus
          />
          <button
            type="submit"
            disabled={loading || !secret}
            className="rounded-full bg-orange-500 px-4 py-3 font-bold text-black disabled:opacity-50"
          >
            {loading ? "Checking…" : "View metrics"}
          </button>
          {error && <p className="text-sm text-red-400">{error}</p>}
        </form>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-2xl px-4 py-8 text-sm">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-black">GARAM admin</h1>
        <button
          onClick={() => void load(secret)}
          className="rounded-full border border-white/20 px-3 py-1.5 text-xs font-semibold"
        >
          Refresh
        </button>
      </div>
      <p className="mb-6 text-xs text-white/40">
        Generated {new Date(metrics.generatedAt).toLocaleString()}. No outside analytics — everything here comes
        straight from the database.
      </p>

      <section className="mb-8 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Stat label="Groups" value={metrics.totals.groups} />
        <Stat label="Players" value={metrics.totals.players} />
        <Stat label="Active players" value={metrics.totals.activePlayers} />
        <Stat label="Holds" value={metrics.totals.holds} />
        <Stat label="Melts" value={metrics.totals.melts} sub={formatPct(metrics.totals.meltRate)} />
        <Stat label="Links sent" value={metrics.totals.linksSent} />
        <Stat label="Links taken" value={metrics.totals.linksClaimed} />
        <Stat label="Avg time to take" value={formatMs(metrics.totals.avgTimeToTakeMs)} isText />
        <Stat
          label="3-day retention"
          value={metrics.retention.day3RetentionPct === null ? "—" : formatPct(metrics.retention.day3RetentionPct / 100)}
          isText
        />
      </section>

      <section className="mb-8">
        <h2 className="mb-2 font-bold uppercase tracking-wide text-white/60">Players per day (IST)</h2>
        <div className="flex flex-col gap-1">
          {metrics.playersPerDay.length === 0 && <p className="text-white/40">No players yet.</p>}
          {metrics.playersPerDay.map((d) => (
            <div key={d.day} className="flex justify-between border-b border-white/10 py-1">
              <span className="text-white/60">{d.day}</span>
              <span className="font-semibold">{d.newPlayers}</span>
            </div>
          ))}
        </div>
      </section>

      <section>
        <h2 className="mb-2 font-bold uppercase tracking-wide text-white/60">Groups</h2>
        <div className="flex flex-col gap-4">
          {metrics.groups.map((g) => (
            <div key={g.groupId} className="rounded-lg border border-white/10 p-3">
              <div className="mb-2 flex items-baseline justify-between">
                <span className="font-bold">
                  {g.name} <span className="text-white/40">· {g.area}</span>
                </span>
                <span className="text-xs text-white/40">Day {g.streakDay}</span>
              </div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-white/70 sm:grid-cols-3">
                <span>Members: {g.members} ({g.activeMembers} active)</span>
                <span>Holds: {g.holds}</span>
                <span>
                  Melts: {g.melts} ({formatPct(g.meltRate)})
                </span>
                <span>
                  Links: {g.linksClaimed}/{g.linksSent} taken
                </span>
                <span>Avg time to take: {formatMs(g.avgTimeToTakeMs)}</span>
              </div>
              {g.streakHistory.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {g.streakHistory.map((day) => (
                    <span
                      key={day.dayNumber}
                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                        day.result === "met"
                          ? "bg-green-500/20 text-green-400"
                          : day.result === "missed"
                            ? "bg-red-500/20 text-red-400"
                            : "bg-white/10 text-white/50"
                      }`}
                      title={`${day.distinctHolders} distinct holders`}
                    >
                      D{day.dayNumber}
                    </span>
                  ))}
                </div>
              )}
            </div>
          ))}
          {metrics.groups.length === 0 && <p className="text-white/40">No groups yet.</p>}
        </div>
      </section>
    </main>
  );
}

function Stat({ label, value, sub, isText }: { label: string; value: number | string; sub?: string; isText?: boolean }) {
  return (
    <div className="rounded-lg border border-white/10 p-3">
      <div className={isText ? "text-lg font-bold" : "text-2xl font-black"}>{value}</div>
      <div className="text-[11px] uppercase tracking-wide text-white/40">
        {label}
        {sub ? ` · ${sub}` : ""}
      </div>
    </div>
  );
}
