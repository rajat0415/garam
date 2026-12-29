"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { resolveCurrentArea } from "@/lib/client/geolocation";
import { loadArea, saveArea } from "@/lib/client/identity";
import { getJson, postJson } from "@/lib/client/api";

type Stage = "loading" | "needs_sign_in" | "needs_nickname" | "resolving_area" | "redirecting";

interface MeResponse {
  signedIn: boolean;
  needsNickname?: boolean;
}

export default function HomePage() {
  const router = useRouter();
  const [stage, setStage] = useState<Stage>("loading");
  const [nickname, setNickname] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(() =>
    typeof window !== "undefined" && new URLSearchParams(window.location.search).get("error") === "auth_failed"
      ? "Google sign-in didn't go through. Please try again."
      : null,
  );
  const [area, setArea] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function run() {
      const me = await getJson<MeResponse>("/api/me").catch(() => null);
      if (cancelled) return;

      if (!me || !me.signedIn) {
        setStage("needs_sign_in");
        return;
      }
      if (me.needsNickname) {
        setStage("needs_nickname");
        return;
      }

      const cachedArea = loadArea();
      if (cachedArea) {
        setStage("redirecting");
        router.push("/games");
        return;
      }

      setStage("resolving_area");
      try {
        const resolvedArea = await resolveCurrentArea();
        if (cancelled) return;
        saveArea(resolvedArea);
        setArea(resolvedArea);
        setStage("redirecting");
        router.push("/games");
      } catch (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Something went wrong");
        setStage("needs_nickname"); // fall back to a visible screen with a retry button
      }
    }

    run();
    return () => {
      cancelled = true;
    };
  }, [router]);

  async function handleSetNickname(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await postJson<{ ok: true }>("/api/me/nickname", { nickname });

      setStage("resolving_area");
      const resolvedArea = await resolveCurrentArea();
      saveArea(resolvedArea);
      setArea(resolvedArea);
      setStage("redirecting");
      router.push("/games");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Something went wrong";
      setError(message === "nickname_taken" ? "That nickname is already taken. Try another." : message);
      setSubmitting(false);
      setStage("needs_nickname");
    }
  }

  function handleSignIn() {
    // Not an internal Next.js page -- an API route that redirects out to Google.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- intentional external redirect
    window.location.href = "/api/auth/google/start";
  }

  if (stage === "loading" || stage === "redirecting") {
    return <main className="flex-1 flex items-center justify-center text-white/60">Taking you in…</main>;
  }

  if (stage === "resolving_area") {
    return <main className="flex-1 flex items-center justify-center text-white/60">Finding your area…</main>;
  }

  return (
    <main className="flex-1 flex flex-col items-center justify-center px-6 py-12 gap-8">
      <div className="text-center">
        <h1 className="text-5xl font-bold tracking-tight">GARAM</h1>
        <p className="text-white/60 mt-2">Games to play with the people around you.</p>
      </div>

      {stage === "needs_sign_in" && (
        <div className="w-full max-w-sm flex flex-col gap-3">
          <button onClick={handleSignIn} className="bg-white text-black rounded-lg px-4 py-3 font-semibold">
            Continue with Google
          </button>
          <p className="text-white/40 text-xs text-center">
            We only use your Google account to keep your profile and points. See{" "}
            <Link href="/privacy" className="underline">
              privacy
            </Link>
            .
          </p>
        </div>
      )}

      {stage === "needs_nickname" && (
        <form onSubmit={handleSetNickname} className="w-full max-w-sm flex flex-col gap-3">
          <input
            className="bg-white/10 rounded-lg px-4 py-3"
            placeholder="Pick a nickname"
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
            required
            autoFocus
          />
          <button disabled={submitting} className="bg-orange-600 rounded-lg px-4 py-3 font-semibold disabled:opacity-50">
            {submitting ? "Saving…" : "Continue"}
          </button>
          <p className="text-white/40 text-xs text-center">
            This is how other players will see you. It&apos;s yours alone -- no one else can take it.
          </p>
        </form>
      )}

      {error && <p className="text-red-400 text-sm text-center max-w-sm">{error}</p>}
      {area && <p className="text-white/30 text-xs text-center">{area}</p>}
    </main>
  );
}
