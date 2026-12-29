import { cookies } from "next/headers";
import { verifySignedId, signId, newId } from "./ids";

const COOKIE_NAME = "garam_c4_user";
const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60;

/**
 * Connect 4 is a separate, lightweight identity from a Garam player: just a
 * random id scoped to this game, no nickname/area storage of its own (those
 * are passed fresh on each matchmaking request). Kept as its own cookie so
 * nothing here can affect a live Garam session.
 */
export async function currentC4UserId(): Promise<string | null> {
  const store = await cookies();
  const raw = store.get(COOKIE_NAME)?.value;
  return verifySignedId(raw);
}

/** Returns the existing id if present, otherwise mints and persists a new one. */
export async function ensureC4UserId(): Promise<string> {
  const existing = await currentC4UserId();
  if (existing) return existing;

  const userId = newId();
  const store = await cookies();
  store.set(COOKIE_NAME, signId(userId), {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: ONE_YEAR_SECONDS,
  });
  return userId;
}

export async function clearC4UserCookie(): Promise<void> {
  const store = await cookies();
  store.delete(COOKIE_NAME);
}
