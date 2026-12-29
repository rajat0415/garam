"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { getJson, postJson } from "@/lib/client/api";
import { pointsForHold } from "@/lib/rules/points";
import { GARAM_CONFIG } from "@/lib/config";
import { useGaramSound } from "@/lib/client/useGaramSound";
import { useLiveSignal } from "@/lib/client/useLiveSignal";
import CoreCanvas from "@/components/CoreCanvas";
import type { GroupView } from "@/lib/engine/view";

export default function HoldClient({ groupId }: { groupId: string }) {
  const router = useRouter();
  const [view, setView] = useState<GroupView | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [lettingGo, setLettingGo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const resolvedRef = useRef(false);
  const sound = useGaramSound();

  const poll = useCallback(async () => {
    try {
      const res = await getJson<{ view: GroupView; yourPlayerId: string | null }>(`/api/groups/${groupId}`);
      setView(res.view);

      if (resolvedRef.current) return;
      if (!(res.view.core.state === "held" && res.view.core.isYou)) {
        resolvedRef.current = true;
        if (res.view.core.state === "melted") {
          router.push(`/group/${groupId}/melted`);
        } else if (res.view.core.state === "waiting_to_pass" && res.view.core.isYou) {
          router.push(`/group/${groupId}/safe`);
        } else {
          router.push(`/group/${groupId}`);
        }
      }
    } catch {
      // transient network hiccup; next poll will retry
    }
  }, [groupId, router]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional: fetch on mount, then poll the server once a second for a melt
    poll();
    const id = setInterval(poll, GARAM_CONFIG.pollMs);
    return () => clearInterval(id);
  }, [poll]);

  useLiveSignal(`garam:${groupId}`, poll);

  useEffect(() => {
    if (!view?.core.heldAt) return;
    const heldAt = new Date(view.core.heldAt).getTime();
    const tick = () => setElapsed((Date.now() - heldAt) / 1000);
    tick();
    const id = setInterval(tick, 100);
    return () => clearInterval(id);
  }, [view?.core.heldAt]);

  // The hum + heartbeat start as soon as we land here, continuing the
  // gesture chain from the "Take it" tap that brought us to this screen.
  useEffect(() => {
    try {
      sound.start();
    } catch {
      // autoplay blocked; the mute/sound button below can unlock it instead
    }
    return () => sound.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- start/stop identity is stable per mount, only want this once
  }, []);

  useEffect(() => {
    sound.setUrgency(Math.min(1, elapsed / 30));
  }, [elapsed, sound]);

  async function handleLetGo() {
    setLettingGo(true);
    setError(null);
    try {
      const result = await postJson<{ outcome: "safe" | "melted" }>(`/api/groups/${groupId}/letgo`, {});
      resolvedRef.current = true;
      sound.stop();
      if (result.outcome === "safe") {
        router.push(`/group/${groupId}/safe`);
      } else {
        router.push(`/group/${groupId}/melted`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not let go");
      setLettingGo(false);
    }
  }

  if (!view) {
    return <main className="flex-1 flex items-center justify-center text-white/60">Loading…</main>;
  }

  const points = pointsForHold(elapsed);
  const heat = Math.min(1, 0.3 + elapsed / 40);

  return (
    <main className="flex-1 flex flex-col items-center justify-center px-6 py-12 gap-8 text-center relative">
      <button
        onClick={sound.toggleMuted}
        aria-label={sound.muted ? "Unmute" : "Mute"}
        className="absolute top-4 right-4 bg-white/10 rounded-full w-10 h-10 flex items-center justify-center text-lg"
      >
        {sound.muted ? "🔇" : "🔊"}
      </button>

      {view.core.isPractice && (
        <p className="text-sky-400 text-sm uppercase tracking-widest">
          Practice hold — you&apos;re safe for the first {GARAM_CONFIG.practiceHold.minSafeSeconds} seconds
        </p>
      )}

      <CoreCanvas heat={heat} size={224} intense />

      <div className="text-7xl font-black tabular-nums">{points}</div>
      <p className="text-white/50 text-sm">points — held {elapsed.toFixed(1)}s</p>

      <button
        onClick={handleLetGo}
        disabled={lettingGo}
        className="bg-white text-black rounded-full px-14 py-6 text-2xl font-black disabled:opacity-50"
      >
        LET GO
      </button>

      {error && <p className="text-red-400 text-sm">{error}</p>}
    </main>
  );
}
