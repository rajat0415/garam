"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { resolveCurrentArea } from "@/lib/client/geolocation";
import { loadIdentity, saveIdentity } from "@/lib/client/identity";

type Step = "idle" | "locating";

function hasReturningIdentity(): boolean {
  if (typeof window === "undefined") return false;
  return loadIdentity() !== null;
}

export default function HomePage() {
  const router = useRouter();
  const [returning] = useState(hasReturningIdentity);
  const [nickname, setNickname] = useState("");
  const [step, setStep] = useState<Step>("idle");
  const [area, setArea] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // A saved nickname+area means we've seen this device before: skip
    // straight to the game picker, no re-asking for nickname or location.
    if (returning) router.replace("/games");
  }, [returning, router]);

  async function handleContinue(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setStep("locating");
    try {
      const resolvedArea = await resolveCurrentArea();
      setArea(resolvedArea);
      saveIdentity({ nickname, area: resolvedArea });
      router.push("/games");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
      setStep("idle");
    }
  }

  const busy = step !== "idle";

  if (returning) {
    return <main className="flex-1 flex items-center justify-center text-white/60">Taking you back in…</main>;
  }

  return (
    <main className="flex-1 flex flex-col items-center justify-center px-6 py-12 gap-8">
      <div className="text-center">
        <h1 className="text-5xl font-bold tracking-tight">GARAM</h1>
        <p className="text-white/60 mt-2">Games to play with the people around you.</p>
      </div>

      <form onSubmit={handleContinue} className="w-full max-w-sm flex flex-col gap-3">
        <input
          className="bg-white/10 rounded-lg px-4 py-3"
          placeholder="Your nickname"
          value={nickname}
          onChange={(e) => setNickname(e.target.value)}
          required
        />
        <button disabled={busy} className="bg-orange-600 rounded-lg px-4 py-3 font-semibold disabled:opacity-50">
          {step === "locating" ? "Finding your area…" : "Continue"}
        </button>
        <p className="text-white/40 text-xs text-center">
          We&apos;ll ask for your location once, just to match you with players nearby -- we only keep the area name
          (e.g. &quot;{area ?? "Bandra, Mumbai"}&quot;), never your exact position. See{" "}
          <Link href="/privacy" className="underline">
            privacy
          </Link>
          .
        </p>
      </form>

      {error && <p className="text-red-400 text-sm text-center max-w-sm">{error}</p>}
    </main>
  );
}
