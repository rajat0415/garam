"use client";

const STORAGE_KEY = "garam_area";

/**
 * Caches the GPS-resolved area name across visits -- localStorage (not
 * sessionStorage), so closing the tab doesn't force a fresh location lookup.
 * Nickname is no longer cached client-side: it lives on the signed-in
 * Google account (see /api/me), which is the actual source of identity now.
 */
export function saveArea(area: string): void {
  window.localStorage.setItem(STORAGE_KEY, area);
}

export function loadArea(): string | null {
  return window.localStorage.getItem(STORAGE_KEY);
}

export function clearArea(): void {
  window.localStorage.removeItem(STORAGE_KEY);
}
