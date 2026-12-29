"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Plus_Jakarta_Sans, DM_Sans } from "next/font/google";
import { resolveCurrentArea } from "@/lib/client/geolocation";
import { loadArea, saveArea } from "@/lib/client/identity";
import { getJson, postJson } from "@/lib/client/api";

// Scoped to "/" only (see garam_nickname_entry.html reference) so the rest of
// GARAM (/games, /group/*, ...) keeps its existing Geist typography untouched.
const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  weight: ["600", "700", "800"],
  subsets: ["latin"],
});
const dmSans = DM_Sans({
  variable: "--font-dmsans",
  weight: ["400", "500", "600"],
  subsets: ["latin"],
});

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

  return (
    <div className={`${jakarta.variable} ${dmSans.variable} contents`}>
      {stage === "loading" || stage === "redirecting" ? (
        <main className="home-bg home-body flex-1 flex items-center justify-center text-[#9ca3b8]">Taking you in…</main>
      ) : stage === "resolving_area" ? (
        <main className="home-bg home-body flex-1 flex items-center justify-center text-[#9ca3b8]">Finding your area…</main>
      ) : (
        <main className="home-bg home-body flex-1 flex flex-col items-center justify-center px-6 py-12">
          <section className="w-full max-w-md flex flex-col items-center gap-6">
            <div className="flex flex-col items-center gap-4 text-center">
              <div className="home-emblem w-12 h-12 rounded-2xl flex items-center justify-center" aria-hidden="true">
                <ControllerIcon />
              </div>
              <div className="flex flex-col items-center gap-1">
                <h1 className="home-display">GARAM</h1>
                <p className="text-[#9ca3b8] text-[15px]">Games to play with the people around you.</p>
              </div>
            </div>

            <div className="home-card w-full rounded-[28px] p-6 sm:p-8 flex flex-col gap-4">
              {stage === "needs_sign_in" && (
                <>
                  <button
                    onClick={handleSignIn}
                    className="home-google-btn w-full h-12 px-8 rounded-full inline-flex items-center justify-center gap-2 active:scale-[0.98] transition-transform home-label-lg"
                  >
                    Continue with Google
                  </button>
                  <p className="home-label-sm text-[#9ca3b8] text-center text-pretty px-1">
                    We only use your Google account to keep your profile and points. See{" "}
                    <Link href="/privacy" className="underline">
                      privacy
                    </Link>
                    .
                  </p>
                </>
              )}

              {stage === "needs_nickname" && (
                <form onSubmit={handleSetNickname} className="flex flex-col gap-4">
                  <div className="relative flex items-center">
                    <span className="absolute left-4 text-[#9ca3b8] pointer-events-none">
                      <PersonIcon />
                    </span>
                    <input
                      className="home-input w-full h-12 pl-11 pr-4 rounded-2xl text-[15px] transition-colors"
                      placeholder="Pick a nickname"
                      value={nickname}
                      onChange={(e) => setNickname(e.target.value)}
                      maxLength={24}
                      autoComplete="nickname"
                      required
                      autoFocus
                    />
                  </div>

                  <button
                    disabled={submitting}
                    className="home-primary-btn w-full h-12 px-8 rounded-full inline-flex items-center justify-center gap-2 shadow-lg active:scale-[0.98] transition-transform disabled:opacity-50 home-label-lg"
                  >
                    {submitting ? "Saving…" : "Continue"}
                    {!submitting && <ArrowForwardIcon />}
                  </button>

                  <p className={`home-label-sm text-center text-pretty px-1 ${error ? "text-[#fb7185]" : "text-[#9ca3b8]"}`}>
                    {error ?? "This is how other players will see you. It's yours alone — no one else can take it."}
                  </p>
                </form>
              )}
            </div>

            {error && stage === "needs_sign_in" && <p className="text-[#fb7185] text-sm text-center max-w-sm">{error}</p>}
            {area && <p className="text-[#9ca3b8]/60 text-xs text-center">{area}</p>}
          </section>
        </main>
      )}
    </div>
  );
}

function ControllerIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M7 8h2m-1-1v2M14.5 9.5h.01M17 11.5h.01M6 8h12a4 4 0 0 1 4 4.5l-.6 3A2.8 2.8 0 0 1 18.7 20a2.8 2.8 0 0 1-2.2-1.1L15 17H9l-1.5 1.9A2.8 2.8 0 0 1 5.3 20a2.8 2.8 0 0 1-2.7-3.5l.6-3A4 4 0 0 1 6 8Z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function PersonIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 20c0-3.3 3.6-6 8-6s8 2.7 8 6"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ArrowForwardIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M5 12h14M13 6l6 6-6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
