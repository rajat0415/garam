import { cookies } from "next/headers";
import { verifySignedId, signId } from "./ids";
import { playersCol } from "@/lib/db/collections";
import type { PlayerDoc } from "@/types/domain";

const COOKIE_NAME = "garam_player";
const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60;

export async function setPlayerCookie(playerId: string): Promise<void> {
  const store = await cookies();
  store.set(COOKIE_NAME, signId(playerId), {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: ONE_YEAR_SECONDS,
  });
}

export async function clearPlayerCookie(): Promise<void> {
  const store = await cookies();
  store.delete(COOKIE_NAME);
}

export async function currentPlayerId(): Promise<string | null> {
  const store = await cookies();
  const raw = store.get(COOKIE_NAME)?.value;
  return verifySignedId(raw);
}

/** Loads the current player doc, if the cookie is present, valid, and not left/deleted. */
export async function currentPlayer(): Promise<PlayerDoc | null> {
  const playerId = await currentPlayerId();
  if (!playerId) return null;
  const col = await playersCol();
  const player = await col.findOne({ _id: playerId, leftAt: null });
  return player ?? null;
}

/** Same, scoped to one group -- the common case for every in-game action. */
export async function currentPlayerInGroup(groupId: string): Promise<PlayerDoc | null> {
  const player = await currentPlayer();
  if (!player || player.groupId !== groupId) return null;
  return player;
}
