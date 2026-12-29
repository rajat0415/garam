import { NextResponse } from "next/server";
import { getJodiView } from "@/lib/engine/jodi";
import { currentUserId } from "@/lib/auth/session";

/** Read-only, fairness-safe board state, polled by the client. */
export async function GET(_request: Request, context: { params: Promise<{ gameId: string }> }) {
  const { gameId } = await context.params;
  const userId = await currentUserId();
  const view = await getJodiView(gameId, userId);
  if (!view) {
    return NextResponse.json({ error: "Game not found" }, { status: 404 });
  }
  return NextResponse.json({ view });
}
