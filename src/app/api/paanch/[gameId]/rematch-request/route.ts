import { NextResponse } from "next/server";
import { requestRematch, getRoomView } from "@/lib/engine/paanchRooms";
import { currentUserId } from "@/lib/auth/session";

/** Both players must call this before a fresh match starts -- unlike Connect4/Jodi's single-tap rematch. */
export async function POST(_request: Request, context: { params: Promise<{ gameId: string }> }) {
  const { gameId } = await context.params;
  const userId = await currentUserId();
  if (!userId) {
    return NextResponse.json({ error: "Join a game first" }, { status: 401 });
  }

  const result = await requestRematch(gameId, userId);
  if (!result.ok) {
    return NextResponse.json({ error: result.reason }, { status: 409 });
  }
  const view = await getRoomView(gameId, userId);
  return NextResponse.json({ ok: true, started: result.started, view });
}
