import { NextResponse } from "next/server";
import { endC4Game } from "@/lib/engine/connect4";
import { currentUserId } from "@/lib/auth/session";

/** Deliberately leaving a match -- see endC4Game. */
export async function POST(_request: Request, context: { params: Promise<{ gameId: string }> }) {
  const { gameId } = await context.params;
  const userId = await currentUserId();
  if (!userId) {
    return NextResponse.json({ error: "Join a game first" }, { status: 401 });
  }

  const result = await endC4Game({ gameId, userId });
  if (!result.ok) {
    return NextResponse.json({ error: result.reason }, { status: 409 });
  }
  return NextResponse.json({ ok: true });
}
