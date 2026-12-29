import { NextResponse } from "next/server";
import { currentPlayerInGroup, clearPlayerCookie } from "@/lib/auth/session";
import { leaveGroupAndDeleteData } from "@/lib/engine/groups";

export async function POST(_request: Request, context: { params: Promise<{ groupId: string }> }) {
  const { groupId } = await context.params;
  const player = await currentPlayerInGroup(groupId);
  if (!player) {
    return NextResponse.json({ error: "Not in this group" }, { status: 401 });
  }

  await leaveGroupAndDeleteData(player);
  await clearPlayerCookie();

  return NextResponse.json({ ok: true });
}
