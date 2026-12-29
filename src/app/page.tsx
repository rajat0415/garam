"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { resolveCurrentArea } from "@/lib/client/geolocation";
import { saveIdentity } from "@/lib/client/identity";

type Step = "idle" | "locating";

export default function HomePage() {
  const router = useRouter();
  const [nickname, setNickname] = useState("");
  const [step, setStep] = useState<Step>("idle");
  const [area, setArea] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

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
