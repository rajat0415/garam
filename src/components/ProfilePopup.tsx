"use client";

import { useState } from "react";
import { postJson } from "@/lib/client/api";

export interface PublicProfile {
  nickname: string;
  garamPoints: number;
  c4Wins: number;
  c4Losses: number;
  c4Draws: number;
  c4Points: number;
  overallPoints: number;
}

/** Small popup window (not a page): shows earned points, lets a player rename. */
export default function ProfilePopup({
  profile,
  onClose,
  onRenamed,
}: {
  profile: PublicProfile;
  onClose: () => void;
  onRenamed: (nickname: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [nickname, setNickname] = useState(profile.nickname);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (nickname === profile.nickname) {
      setEditing(false);
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await postJson<{ ok: true }>("/api/me/nickname", { nickname });
      onRenamed(nickname);
      setEditing(false);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Something went wrong";
      setError(message === "nickname_taken" ? "That nickname is already taken." : message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 px-4" onClick={onClose}>
      <div
        className="bg-neutral-900 border border-white/10 rounded-2xl w-full max-w-sm p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold">Profile</h2>
          <button onClick={onClose} className="text-white/40 text-sm">
            Close
          </button>
        </div>

        {editing ? (
          <form onSubmit={handleSave} className="flex flex-col gap-2 mb-4">
            <input
              className="bg-white/10 rounded-lg px-3 py-2 text-sm"
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              autoFocus
              required
            />
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={submitting}
                className="bg-orange-600 rounded-lg px-3 py-2 text-sm font-semibold disabled:opacity-50"
              >
                {submitting ? "Saving…" : "Save"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditing(false);
                  setNickname(profile.nickname);
                  setError(null);
                }}
                className="bg-white/10 rounded-lg px-3 py-2 text-sm"
              >
                Cancel
              </button>
            </div>
            {error && <p className="text-red-400 text-xs">{error}</p>}
          </form>
        ) : (
          <div className="flex items-center justify-between mb-4">
            <span className="text-xl font-bold">{profile.nickname}</span>
            <button onClick={() => setEditing(true)} className="text-white/40 text-xs underline">
              Change nickname
            </button>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3 text-sm">
          <Stat label="Overall points" value={profile.overallPoints} highlight />
          <Stat label="GARAM points" value={profile.garamPoints} />
          <Stat label="Connect 4 points" value={profile.c4Points} />
          <Stat label="Connect 4 record" value={`${profile.c4Wins}-${profile.c4Losses}-${profile.c4Draws}`} />
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value, highlight }: { label: string; value: string | number; highlight?: boolean }) {
  return (
    <div className="bg-white/5 rounded-xl px-3 py-3">
      <div className="text-white/40 text-xs">{label}</div>
      <div className={highlight ? "text-orange-400 text-xl font-bold mt-1" : "text-lg font-bold mt-1"}>{value}</div>
    </div>
  );
}
