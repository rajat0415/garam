import { NextResponse } from "next/server";
import { c4MoveSchema } from "@/lib/validation";
import { submitMove, getRoomView } from "@/lib/engine/c4Rooms";
import { currentUserId } from "@/lib/auth/session";

/**
 * HTTP fallback only -- used when the player's WebSocket is down. Goes
 * through the exact same in-memory room (submitMove) as the WebSocket path,
 * so there's never a second writer for the same game.
 */
export async function POST(request: Request, context: { params: Promise<{ gameId: string }> }) {
  const { gameId } = await context.params;
  const userId = await currentUserId();
  if (!userId) {
    return NextResponse.json({ error: "Join a game first" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = c4MoveSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  }

  const result = await submitMove(gameId, { userId, col: parsed.data.col, moveId: parsed.data.moveId });
  if (!result.ok) {
    return NextResponse.json({ error: result.reason }, { status: 409 });
  }
  // Includes the fresh view so the HTTP-fallback caller can apply it directly
  // instead of waiting on its next 3s poll -- the state itself is the response, not just an ack.
  const view = await getRoomView(gameId, userId);
  return NextResponse.json({ ok: true, view });
}
