import { NextResponse } from "next/server";
import { endRoomGame } from "@/lib/engine/jodiRooms";
import { currentUserId } from "@/lib/auth/session";

/** Deliberately leaving a match -- see endRoomGame. */
export async function POST(_request: Request, context: { params: Promise<{ gameId: string }> }) {
  const { gameId } = await context.params;
  const userId = await currentUserId();
  if (!userId) {
    return NextResponse.json({ error: "Join a game first" }, { status: 401 });
  }
  const result = await endRoomGame(gameId, userId);
  if (!result.ok) {
    return NextResponse.json({ error: result.reason }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
