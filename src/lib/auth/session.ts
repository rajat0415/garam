import { cookies } from "next/headers";
import { verifySignedId, signId } from "./ids";
import { playersCol, usersCol } from "@/lib/db/collections";
import type { PlayerDoc, UserDoc } from "@/types/domain";

const COOKIE_NAME = "garam_user";
const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60;

/**
 * One cookie, one account, used everywhere -- GARAM, Connect 4, the profile
 * popup. Replaces the old per-game anonymous cookies (garam_player,
 * garam_c4_user) now that sign-in with Google gives every real person a
 * single persistent identity.
 */
export async function setUserCookie(userId: string): Promise<void> {
  const store = await cookies();
  store.set(COOKIE_NAME, signId(userId), {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: ONE_YEAR_SECONDS,
  });
}

export async function clearUserCookie(): Promise<void> {
  const store = await cookies();
  store.delete(COOKIE_NAME);
}

export async function currentUserId(): Promise<string | null> {
  const store = await cookies();
  const raw = store.get(COOKIE_NAME)?.value;
  return verifySignedId(raw);
}

export async function currentUser(): Promise<UserDoc | null> {
  const userId = await currentUserId();
  if (!userId) return null;
  const users = await usersCol();
  return users.findOne({ _id: userId });
}

/** The caller's player row in one specific group, if they've joined it. */
export async function currentPlayerInGroup(groupId: string): Promise<PlayerDoc | null> {
  const userId = await currentUserId();
  if (!userId) return null;
  const players = await playersCol();
  return players.findOne({ groupId, userId, leftAt: null });
}
