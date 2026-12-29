import { NextResponse } from "next/server";
import { joinByAreaSchema } from "@/lib/validation";
import { findOrJoinGroupByArea } from "@/lib/engine/groups";
import { currentPlayerId, setPlayerCookie } from "@/lib/auth/session";

/**
 * The only way to join the game now: nickname + an area name, reverse-
 * geocoded from GPS entirely client-side (see /privacy). Players are
 * matched into one shared group per area automatically -- no manual group
 * name or invite code. The caller's existing cookie (if any) is passed
 * through so re-entering GARAM reuses that player instead of duplicating it.
 */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = joinByAreaSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  }

  const existingPlayerId = await currentPlayerId();
  const result = await findOrJoinGroupByArea({ ...parsed.data, existingPlayerId });
  if (!result.ok) {
    return NextResponse.json({ error: result.reason }, { status: 409 });
  }

  await setPlayerCookie(result.playerId);

  return NextResponse.json({ groupId: result.groupId, recoverySecret: result.recoverySecret });
}
