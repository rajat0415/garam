import { NextResponse } from "next/server";
import { paanchGuessSchema } from "@/lib/validation";
import { submitGuess, getRoomView } from "@/lib/engine/paanchRooms";
import { currentUserId } from "@/lib/auth/session";

/**
 * HTTP fallback only -- used when the player's WebSocket is down. Goes
 * through the exact same in-memory room (submitGuess) as the WebSocket path,
 * so there's never a second writer for the same game.
 */
export async function POST(request: Request, context: { params: Promise<{ gameId: string }> }) {
  const { gameId } = await context.params;
  const userId = await currentUserId();
  if (!userId) {
    return NextResponse.json({ error: "Join a game first" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = paanchGuessSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  }

  const result = await submitGuess(gameId, { userId, word: parsed.data.word, guessId: parsed.data.guessId });
  if (!result.ok) {
    return NextResponse.json({ error: result.reason }, { status: 409 });
  }
  const view = await getRoomView(gameId, userId);
  return NextResponse.json({ ok: true, view });
}
