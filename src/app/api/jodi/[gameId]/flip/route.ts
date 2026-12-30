import { NextResponse } from "next/server";
import { jodiFlipSchema } from "@/lib/validation";
import { submitFlip, getRoomView } from "@/lib/engine/jodiRooms";
import { currentUserId } from "@/lib/auth/session";

/**
 * HTTP fallback only -- used when the player's WebSocket is down. Goes
 * through the exact same in-memory room (submitFlip) as the WebSocket path,
 * so there's never a second writer for the same game.
 */
export async function POST(request: Request, context: { params: Promise<{ gameId: string }> }) {
  const { gameId } = await context.params;
  const userId = await currentUserId();
  if (!userId) {
    return NextResponse.json({ error: "Join a game first" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = jodiFlipSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  }

  const result = await submitFlip(gameId, {
    userId,
    position: parsed.data.position,
    moveId: parsed.data.moveId,
    version: parsed.data.version,
  });
  if (!result.ok) {
    return NextResponse.json({ error: result.reason }, { status: 409 });
  }
  // Includes the fresh view so the HTTP-fallback caller can apply it directly
  // instead of waiting on its next poll -- the state itself is the response, not just an ack.
  const view = await getRoomView(gameId, userId);
  return NextResponse.json({ ok: true, view });
}
