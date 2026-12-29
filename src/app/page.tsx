"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { postJson } from "@/lib/client/api";

export default function HomePage() {
  const router = useRouter();
  const [mode, setMode] = useState<"create" | "join">("create");
  const [name, setName] = useState("");
  const [area, setArea] = useState("");
  const [nickname, setNickname] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await postJson<{ groupId: string }>("/api/groups", { name, area, nickname });
      router.push(`/group/${result.groupId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  async function handleJoin(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await postJson<{ groupId: string }>("/api/groups/join", { inviteCode, nickname, area });
      router.push(`/group/${result.groupId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex-1 flex flex-col items-center justify-center px-6 py-12 gap-8">
      <div className="text-center">
        <h1 className="text-5xl font-bold tracking-tight">GARAM</h1>
        <p className="text-white/60 mt-2">Keep the core alive. Pass it before it melts.</p>
      </div>

      <div className="flex gap-2 text-sm">
        <button
          onClick={() => setMode("create")}
          className={`px-4 py-2 rounded-full ${mode === "create" ? "bg-orange-600" : "bg-white/10"}`}
        >
          Start a group
        </button>
        <button
          onClick={() => setMode("join")}
          className={`px-4 py-2 rounded-full ${mode === "join" ? "bg-orange-600" : "bg-white/10"}`}
        >
          Join a group
        </button>
      </div>

      {mode === "create" ? (
        <form onSubmit={handleCreate} className="w-full max-w-sm flex flex-col gap-3">
          <input
            className="bg-white/10 rounded-lg px-4 py-3"
            placeholder="Group name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
          <input
            className="bg-white/10 rounded-lg px-4 py-3"
            placeholder="Area (e.g. Bandra, Mumbai)"
            value={area}
            onChange={(e) => setArea(e.target.value)}
            required
          />
          <input
            className="bg-white/10 rounded-lg px-4 py-3"
            placeholder="Your nickname"
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
            required
          />
          <button disabled={busy} className="bg-orange-600 rounded-lg px-4 py-3 font-semibold disabled:opacity-50">
            {busy ? "Creating…" : "Create group"}
          </button>
        </form>
      ) : (
        <form onSubmit={handleJoin} className="w-full max-w-sm flex flex-col gap-3">
          <input
            className="bg-white/10 rounded-lg px-4 py-3"
            placeholder="Invite code"
            value={inviteCode}
            onChange={(e) => setInviteCode(e.target.value)}
            required
          />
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
          <button disabled={busy} className="bg-orange-600 rounded-lg px-4 py-3 font-semibold disabled:opacity-50">
            {busy ? "Joining…" : "Join group"}
          </button>
        </form>
      )}

      {error && <p className="text-red-400 text-sm">{error}</p>}

      <Link href="/privacy" className="text-xs text-white/40 mt-6">
        Privacy
      </Link>
    </main>
  );
}
