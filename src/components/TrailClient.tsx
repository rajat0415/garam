"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getJson } from "@/lib/client/api";
import type { TrailEntry } from "@/lib/engine/trail";

const OUTCOME_LABEL: Record<TrailEntry["outcome"], string> = {
  safe: "safe",
  melted: "melted it",
  holding: "holding now",
};

export default function TrailClient({ groupId }: { groupId: string }) {
  const [trail, setTrail] = useState<TrailEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getJson<{ trail: TrailEntry[] }>(`/api/groups/${groupId}/trail`)
      .then((res) => setTrail(res.trail))
      .catch((err) => setError(err instanceof Error ? err.message : "Could not load the trail"));
  }, [groupId]);

  return (
    <main className="flex-1 flex flex-col items-center px-6 py-12 gap-6 max-w-md mx-auto w-full">
      <h1 className="text-4xl font-bold">The trail</h1>
      <p className="text-white/50 text-sm text-center">Where the core has been, most recent first.</p>

      {error && <p className="text-red-400 text-sm">{error}</p>}

      {trail && (
        <ol className="flex flex-col gap-2 w-full">
          {trail.length === 0 && <p className="text-white/40">The core hasn&apos;t moved yet.</p>}
          {trail.map((entry, i) => (
            <li key={`${entry.at}-${i}`} className="flex flex-col bg-white/5 rounded-lg px-4 py-3">
              <div className="flex justify-between">
                <span className="font-semibold">{entry.nickname}</span>
                <span className="text-white/50 text-sm">{OUTCOME_LABEL[entry.outcome]}</span>
              </div>
              <div className="flex justify-between text-sm text-white/40">
                <span>{entry.area}</span>
                <span>{entry.points > 0 ? `${entry.points} pts` : ""}</span>
              </div>
            </li>
          ))}
        </ol>
      )}

      <Link href={`/group/${groupId}`} className="bg-white/10 rounded-full px-8 py-4 font-semibold">
        Back to the group
      </Link>
    </main>
  );
}
