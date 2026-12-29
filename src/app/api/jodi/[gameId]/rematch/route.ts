import { NextResponse } from "next/server";
import { rematchJodiGame } from "@/lib/engine/jodi";
import { currentUserId } from "@/lib/auth/session";

export async function POST(_request: Request, context: { params: Promise<{ gameId: string }> }) {
  const { gameId } = await context.params;
  const userId = await currentUserId();
  if (!userId) {
    return NextResponse.json({ error: "Join a game first" }, { status: 401 });
  }
  const result = await rematchJodiGame({ gameId, userId });
  if (!result.ok) {
    return NextResponse.json({ error: result.reason }, { status: 409 });
  }
  return NextResponse.json({ gameId: result.gameId });
}
