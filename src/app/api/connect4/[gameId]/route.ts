import { NextResponse } from "next/server";
import { getC4View } from "@/lib/engine/connect4";
import { currentC4UserId } from "@/lib/auth/c4session";

/** Read-only board state, polled by the client. */
export async function GET(_request: Request, context: { params: Promise<{ gameId: string }> }) {
  const { gameId } = await context.params;
  const userId = await currentC4UserId();
  const view = await getC4View(gameId, userId);
  if (!view) {
    return NextResponse.json({ error: "Game not found" }, { status: 404 });
  }
  return NextResponse.json({ view });
}
