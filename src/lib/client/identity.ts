"use client";

const STORAGE_KEY = "garam_identity";

export interface Identity {
  nickname: string;
  area: string;
}

/**
 * Carries nickname+area from the entry screen to the game picker, and keeps
 * it across refreshes and new visits -- localStorage (not sessionStorage),
 * so closing the tab doesn't force the nickname/location step again. Only
 * cleared by an explicit logout.
 */
export function saveIdentity(identity: Identity): void {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(identity));
}

export function loadIdentity(): Identity | null {
  const raw = window.localStorage.getItem(STORAGE_KEY);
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

export function clearIdentity(): void {
  window.localStorage.removeItem(STORAGE_KEY);
}
