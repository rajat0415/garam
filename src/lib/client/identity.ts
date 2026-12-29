"use client";

const STORAGE_KEY = "garam_identity";

export interface Identity {
  nickname: string;
  area: string;
}

/** Just enough to carry nickname+area from the entry screen to the game picker -- not a server identity. */
export function saveIdentity(identity: Identity): void {
  window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(identity));
}

export function loadIdentity(): Identity | null {
  const raw = window.sessionStorage.getItem(STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<Identity>;
    if (typeof parsed.nickname === "string" && typeof parsed.area === "string") {
      return { nickname: parsed.nickname, area: parsed.area };
    }
  } catch {
    // fall through
  }
  return null;
}
