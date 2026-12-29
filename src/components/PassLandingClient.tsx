"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getJson, postJson } from "@/lib/client/api";

interface PreviewResponse {
  groupId: string;
  groupName: string;
  streakDay: number;
  fromNickname: string;
  status: "pending" | "claimed" | "returned" | "expired";
}

export default function PassLandingClient({ token }: { token: string }) {
  const router = useRouter();
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [needsProfile, setNeedsProfile] = useState(false);
  const [nickname, setNickname] = useState("");
  const [area, setArea] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    getJson<PreviewResponse>(`/api/pass/${token}`)
      .then(setPreview)
      .catch((err) => setError(err instanceof Error ? err.message : "This link isn't working"));
  }, [token]);

  async function handleTake(e?: React.FormEvent) {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    setFormError(null);
    try {
      const result = await postJson<{ groupId: string; error?: string }>(`/api/pass/${token}/take`, needsProfile ? { nickname, area } : {});
      router.push(`/group/${result.groupId}/hold`);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not take the core";
      if (message === "nickname_required") {
        setNeedsProfile(true);
      } else if (message === "nickname_taken") {
        setNeedsProfile(true);
        setFormError("Someone in this group is already using that nickname -- try another.");
      } else {
        setError(message);
      }
    } finally {
      setBusy(false);
    }
  }

  if (error) {
    return (
      <main className="flex-1 flex items-center justify-center px-6 text-center text-white/60">{error}</main>
    );
  }

  if (!preview) {
    return <main className="flex-1 flex items-center justify-center text-white/60">Loading…</main>;
  }

  if (preview.status !== "pending") {
    return (
      <main className="flex-1 flex flex-col items-center justify-center gap-4 px-6 text-center">
        <h1 className="text-3xl font-bold">
          {preview.status === "claimed" ? "Already taken" : "This link expired"}
        </h1>
        <p className="text-white/60">Head to the group to see what&apos;s happening now.</p>
      </main>
    );
  }

  return (
    <main className="flex-1 flex flex-col items-center justify-center gap-6 px-6 text-center">
      <p className="text-white/50 text-sm uppercase tracking-widest">{preview.groupName}</p>
      <h1 className="text-3xl font-bold">
        {preview.fromNickname} sent you the core. Day {preview.streakDay}. Take it?
      </h1>

      {needsProfile && (
        <form onSubmit={handleTake} className="w-full max-w-sm flex flex-col gap-3">
          <input
            className="bg-white/10 rounded-lg px-4 py-3"
            placeholder="Your nickname"
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
            required
          />
          <input
            className="bg-white/10 rounded-lg px-4 py-3"
            placeholder="Area (e.g. Bandra, Mumbai)"
            value={area}
            onChange={(e) => setArea(e.target.value)}
            required
          />
          <button disabled={busy} className="bg-orange-600 rounded-full px-10 py-5 text-xl font-bold disabled:opacity-50">
            {busy ? "Taking…" : "Take it"}
          </button>
          {formError && <p className="text-red-400 text-sm">{formError}</p>}
        </form>
      )}

      {!needsProfile && (
        <button
          onClick={() => handleTake()}
          disabled={busy}
          className="bg-orange-600 rounded-full px-10 py-5 text-xl font-bold disabled:opacity-50"
        >
          {busy ? "Taking…" : "Take it"}
        </button>
      )}
    </main>
  );
}
