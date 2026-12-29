"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getJson, postJson } from "@/lib/client/api";
import type { GroupView } from "@/lib/engine/view";

export default function SafeClient({ groupId }: { groupId: string }) {
  const router = useRouter();
  const [view, setView] = useState<GroupView | null>(null);
  const [sending, setSending] = useState(false);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const poll = useCallback(async () => {
    try {
      const res = await getJson<{ view: GroupView }>(`/api/groups/${groupId}`);
      setView(res.view);
      if (res.view.core.state === "free" || (res.view.core.state === "held" && !res.view.core.isYou)) {
        router.push(`/group/${groupId}`);
      }
    } catch {
      // transient; retry next tick
    }
  }, [groupId, router]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional: fetch on mount, then poll the server for live game state
    poll();
    const id = setInterval(poll, 3000);
    return () => clearInterval(id);
  }, [poll]);

  async function handleSend() {
    setSending(true);
    setError(null);
    try {
      const isResend = view?.core.returnedAwaitingResend ?? false;
      const result = await postJson<{ url: string }>(`/api/groups/${groupId}/pass`, { isResend });
      setShareUrl(result.url);

      const shareData = {
        title: "GARAM",
        text: "The core is hot. Take it before it melts.",
        url: result.url,
      };
      if (navigator.share) {
        try {
          await navigator.share(shareData);
        } catch {
          // user cancelled the native share sheet; the wa.me fallback button stays visible
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create a pass link");
    } finally {
      setSending(false);
    }
  }

  if (!view) {
    return <main className="flex-1 flex items-center justify-center text-white/60">Loading…</main>;
  }

  const waLink = shareUrl
    ? `https://wa.me/?text=${encodeURIComponent(`The core is hot. Take it before it melts. ${shareUrl}`)}`
    : null;

  return (
    <main className="flex-1 flex flex-col items-center justify-center px-6 py-12 gap-6 text-center">
      <h1 className="text-5xl font-bold">Safe</h1>
      <p className="text-white/60">
        {view.core.returnedAwaitingResend
          ? "Nobody took it in time. Send it again, hotter."
          : "You held it. Points saved."}
      </p>
      <div className="text-6xl font-black tabular-nums">{view.core.pendingPoints ?? 0}</div>

      {!shareUrl ? (
        <button
          onClick={handleSend}
          disabled={sending}
          className="bg-orange-600 rounded-full px-10 py-5 text-xl font-bold disabled:opacity-50"
        >
          {sending ? "Creating link…" : "Send to a friend"}
        </button>
      ) : (
        <div className="flex flex-col gap-3 w-full max-w-sm">
          <p className="text-white/50 text-sm">Link ready — share it any way you like:</p>
          {waLink && (
            <a href={waLink} target="_blank" rel="noreferrer" className="bg-green-600 rounded-lg px-4 py-3 font-semibold">
              Open WhatsApp
            </a>
          )}
          <button
            onClick={() => navigator.clipboard.writeText(shareUrl)}
            className="bg-white/10 rounded-lg px-4 py-3 font-semibold"
          >
            Copy link
          </button>
        </div>
      )}

      {error && <p className="text-red-400 text-sm">{error}</p>}
    </main>
  );
}
