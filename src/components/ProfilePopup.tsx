"use client";

import { useState } from "react";
import { postJson } from "@/lib/client/api";
import { clearArea } from "@/lib/client/identity";

export interface PublicProfile {
  nickname: string;
  garamPoints: number;
  c4Wins: number;
  c4Losses: number;
  c4Draws: number;
  c4Points: number;
  jodiWins: number;
  jodiLosses: number;
  jodiDraws: number;
  jodiPoints: number;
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
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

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

  async function handleDeleteAccount() {
    setDeleting(true);
    try {
      await postJson<{ ok: true }>("/api/me/delete", {});
    } catch {
      // best-effort -- the cookie is cleared server-side regardless once signed in
    }
    clearArea();
    // Hard navigation, not router.push: same reasoning as LogoutButton -- a soft
    // nav can reactivate a stale, already-mounted "/" from Next's router cache.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- intentional hard reset, see above
    window.location.href = "/";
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
          <Stat label="Jodi points" value={profile.jodiPoints} />
          <Stat label="Jodi record" value={`${profile.jodiWins}-${profile.jodiLosses}-${profile.jodiDraws}`} />
        </div>

        <div className="mt-5 pt-4 border-t border-white/10">
          {!confirmingDelete ? (
            <button onClick={() => setConfirmingDelete(true)} className="text-red-400/70 text-xs underline">
              Delete my account
            </button>
          ) : (
            <div className="flex flex-col gap-2">
              <p className="text-white/50 text-xs">
                This permanently deletes your account, points, and nickname -- any games in progress are ended. This
                can&apos;t be undone.
              </p>
              <div className="flex gap-2">
                <button
                  onClick={handleDeleteAccount}
                  disabled={deleting}
                  className="bg-red-600 rounded-lg px-3 py-2 text-xs font-semibold disabled:opacity-50"
                >
                  {deleting ? "Deleting…" : "Yes, delete it"}
                </button>
                <button
                  onClick={() => setConfirmingDelete(false)}
                  disabled={deleting}
                  className="bg-white/10 rounded-lg px-3 py-2 text-xs disabled:opacity-50"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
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
