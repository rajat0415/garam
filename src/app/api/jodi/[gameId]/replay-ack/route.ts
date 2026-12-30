import { NextResponse } from "next/server";
import { z } from "zod";
import { ackReplay } from "@/lib/engine/jodiRooms";
import { currentUserId } from "@/lib/auth/session";

const bodySchema = z.object({ upTo: z.number().int().min(0) });

/** Marks flips up to `upTo` as "shown" to this player -- the client calls this after actually displaying each one, never before (see CLAUDE.md's replay contract). */
export async function POST(request: Request, context: { params: Promise<{ gameId: string }> }) {
  const { gameId } = await context.params;
  const userId = await currentUserId();
  if (!userId) {
    return NextResponse.json({ error: "Join a game first" }, { status: 401 });
  }
  const body = await request.json().catch(() => null);
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid input" }, { status: 400 });
  }
  await ackReplay(gameId, userId, parsed.data.upTo);
  return NextResponse.json({ ok: true });
}
