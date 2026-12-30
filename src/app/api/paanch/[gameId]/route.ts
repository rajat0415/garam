import { NextResponse } from "next/server";
import { getRoomView } from "@/lib/engine/paanchRooms";
import { currentUserId } from "@/lib/auth/session";

/** Read-only board state. Only used for the very first load and as the fallback poll while the socket is down -- see server.ts/usePaanchSocket. */
export async function GET(_request: Request, context: { params: Promise<{ gameId: string }> }) {
  const { gameId } = await context.params;
  const userId = await currentUserId();
  const view = await getRoomView(gameId, userId);
  if (!view) {
    return NextResponse.json({ error: "Game not found" }, { status: 404 });
  }
  return NextResponse.json({ view });
}
