import { NextResponse } from "next/server";
import { currentPlayerInGroup } from "@/lib/auth/session";
import { leaveGroupAndDeleteData } from "@/lib/engine/groups";

/**
 * Leaving a group only deletes this player row's personal data -- it does
 * not sign the account out of anything else (GARAM is one game among
 * several now; the account session is shared across all of them).
 */
export async function POST(_request: Request, context: { params: Promise<{ groupId: string }> }) {
  const { groupId } = await context.params;
  const player = await currentPlayerInGroup(groupId);
  if (!player) {
    return NextResponse.json({ error: "Not in this group" }, { status: 401 });
  }

  await leaveGroupAndDeleteData(player);

  return NextResponse.json({ ok: true });
}
