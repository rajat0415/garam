"use client";

import { useState } from "react";
import { clearArea } from "@/lib/client/identity";

/** Signs out of the Google account and forgets this device's cached area -- only on an explicit tap, never automatically. */
export default function LogoutButton({ className }: { className?: string }) {
  const [busy, setBusy] = useState(false);

  async function handleLogout() {
    setBusy(true);
    try {
      await fetch("/api/logout", { method: "POST" });
    } catch {
      // clear local state regardless -- the cookies are httpOnly and expire anyway
    }
    clearArea();
    // A full navigation, not router.push: a soft navigation can reactivate an
    // already-mounted "/" from Next's router cache, whose returning-user state
    // was resolved before this logout -- stale, and it would bounce straight
    // back to /games despite localStorage now being empty.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- intentional hard reset, see above
    window.location.href = "/";
  }

  return (
    <button
      onClick={handleLogout}
      disabled={busy}
      className={className ?? "text-white/50 text-xs underline disabled:opacity-50"}
    >
      {busy ? "Logging out…" : "Logout"}
    </button>
  );
}
