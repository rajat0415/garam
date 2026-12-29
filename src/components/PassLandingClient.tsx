"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getJson, postJson } from "@/lib/client/api";
import { loadArea, saveArea } from "@/lib/client/identity";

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
  const [needsArea, setNeedsArea] = useState(false);
  const [needsSignIn, setNeedsSignIn] = useState(false);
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
      const cachedArea = loadArea();
      const body = needsArea ? { area } : cachedArea ? { area: cachedArea } : {};
      const result = await postJson<{ groupId: string }>(`/api/pass/${token}/take`, body);
      if (area) saveArea(area);
      router.push(`/group/${result.groupId}/hold`);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not take the core";
      if (message === "not_signed_in") {
        setNeedsSignIn(true);
      } else if (message === "area_required") {
        setNeedsArea(true);
      } else if (message === "nickname_required") {
        setFormError("Finish setting up your account first.");
      } else {
        setError(message);
      }
    } finally {
      setBusy(false);
    }
  }

  function handleSignIn() {
    // Not an internal Next.js page -- an API route that redirects out to Google.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- intentional external redirect
    window.location.href = `/api/auth/google/start?redirect=${encodeURIComponent(`/p/${token}`)}`;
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

      {needsSignIn && (
        <button onClick={handleSignIn} className="bg-white text-black rounded-lg px-6 py-3 font-semibold">
          Continue with Google
        </button>
      )}

      {!needsSignIn && needsArea && (
        <form onSubmit={handleTake} className="w-full max-w-sm flex flex-col gap-3">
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

      {!needsSignIn && !needsArea && (
        <button
          onClick={() => handleTake()}
          disabled={busy}
          className="bg-orange-600 rounded-full px-10 py-5 text-xl font-bold disabled:opacity-50"
        >
          {busy ? "Taking…" : "Take it"}
        </button>
      )}
      {!needsSignIn && !needsArea && formError && <p className="text-red-400 text-sm">{formError}</p>}
    </main>
  );
}
