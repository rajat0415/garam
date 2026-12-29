import { NextResponse } from "next/server";
import { ackJodiReplay } from "@/lib/engine/jodi";
import { currentUserId } from "@/lib/auth/session";

/** Marks every flip currently in the log as "shown" to this player, unblocking their next flip. */
export async function POST(_request: Request, context: { params: Promise<{ gameId: string }> }) {
  const { gameId } = await context.params;
  const userId = await currentUserId();
  if (!userId) {
    return NextResponse.json({ error: "Join a game first" }, { status: 401 });
  }
  await ackJodiReplay({ gameId, userId });
  return NextResponse.json({ ok: true });
}
