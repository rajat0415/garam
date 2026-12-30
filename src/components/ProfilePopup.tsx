"use client";

import { useState } from "react";
import { postJson } from "@/lib/client/api";
import { clearArea } from "@/lib/client/identity";

export interface PublicProfile {
  nickname: string;
}

/** Small popup window (not a page): nickname + rename + delete account. Lifetime points/records live on /leaderboard instead. */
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
        className="profile-sheet profile-body w-full max-w-[428px] rounded-[28px] p-6 flex flex-col items-center gap-5 relative shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          aria-label="Close"
          onClick={onClose}
          className="profile-close-btn w-8 h-8 rounded-full flex items-center justify-center absolute top-5 right-5 cursor-pointer"
        >
          <span className="material-symbols-outlined text-[16px]">close</span>
        </button>

        <div className="flex flex-col items-center gap-2.5 pt-2">
          <div className="profile-avatar profile-display w-14 h-14 rounded-full flex items-center justify-center">
            {profile.nickname.charAt(0).toUpperCase()}
          </div>
          {editing ? (
            <form onSubmit={handleSave} className="flex flex-col items-center gap-2 w-full">
              <input
                className="profile-input profile-label w-full rounded-full px-4 py-2 text-center"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                autoFocus
                required
              />
              {error && <p className="text-[#f87171] text-xs">{error}</p>}
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className="profile-label px-4 py-1.5 rounded-full bg-[#ff7a59] text-[#12131a] disabled:opacity-50 cursor-pointer"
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
                  disabled={submitting}
                  className="profile-action-btn profile-label px-4 py-1.5 rounded-full cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <span className="profile-display">{profile.nickname}</span>
          )}
        </div>

        {!editing && (
          <div className="w-full flex flex-col gap-2.5">
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="profile-action-btn profile-label w-full h-11 rounded-full inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <span className="material-symbols-outlined text-[17px]" style={{ color: "#9ca3b8" }}>
                edit
              </span>
              <span>Change nickname</span>
            </button>

            {!confirmingDelete ? (
              <button
                type="button"
                onClick={() => setConfirmingDelete(true)}
                className="profile-danger-btn profile-label w-full h-11 rounded-full inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[17px]">delete_outline</span>
                <span>Delete my account</span>
              </button>
            ) : (
              <div className="flex flex-col gap-2.5">
                <p className="text-xs text-center" style={{ color: "#9ca3b8" }}>
                  This permanently deletes your account, points, and nickname -- any games in progress are ended.
                  This can&apos;t be undone.
                </p>
                <div className="flex gap-2.5">
                  <button
                    type="button"
                    onClick={handleDeleteAccount}
                    disabled={deleting}
                    className="profile-label flex-1 h-11 rounded-full bg-[#f87171] text-[#12131a] disabled:opacity-50 cursor-pointer"
                  >
                    {deleting ? "Deleting…" : "Yes, delete it"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmingDelete(false)}
                    disabled={deleting}
                    className="profile-action-btn profile-label flex-1 h-11 rounded-full disabled:opacity-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
