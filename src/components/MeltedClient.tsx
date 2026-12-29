"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { getJson } from "@/lib/client/api";
import type { GroupView } from "@/lib/engine/view";

export default function MeltedClient({ groupId }: { groupId: string }) {
  const [view, setView] = useState<GroupView | null>(null);
  const [sharing, setSharing] = useState(false);
  const cardUrl = `/group/${groupId}/melted/card`;

  useEffect(() => {
    getJson<{ view: GroupView }>(`/api/groups/${groupId}`)
      .then((res) => setView(res.view))
      .catch(() => {});
  }, [groupId]);

  async function handleShare() {
    setSharing(true);
    try {
      const res = await fetch(cardUrl);
      const blob = await res.blob();
      const file = new File([blob], "garam-melted.png", { type: "image/png" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: "GARAM", text: "The core melted." });
      } else {
        window.open(cardUrl, "_blank");
      }
    } catch {
      window.open(cardUrl, "_blank");
    } finally {
      setSharing(false);
    }
  }

  return (
    <main className="flex-1 flex flex-col items-center justify-center px-6 py-12 gap-6 text-center">
      <h1 className="text-6xl font-black text-red-500">Melted</h1>
      <p className="text-white/60">
        {view ? `Day ${view.streakDay} ended. The streak resets to Day 1.` : "The core melted."}
      </p>
      <p className="text-white/40 text-sm">A fresh core appears in a few minutes.</p>

      {/* eslint-disable-next-line @next/next/no-img-element -- dynamically generated image, not an optimizable static asset */}
      <img src={cardUrl} alt="Melted share card" className="w-full max-w-sm rounded-xl" />

      <div className="flex gap-3">
        <button onClick={handleShare} disabled={sharing} className="bg-orange-600 rounded-full px-6 py-3 font-semibold disabled:opacity-50">
          {sharing ? "Sharing…" : "Share"}
        </button>
        <Link href={`/group/${groupId}`} className="bg-white/10 rounded-full px-6 py-3 font-semibold">
          Back to the group
        </Link>
      </div>
    </main>
  );
}
