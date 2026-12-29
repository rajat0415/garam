import { NextResponse } from "next/server";
import { jodiFlipSchema } from "@/lib/validation";
import { applyJodiFlip } from "@/lib/engine/jodi";
import { currentUserId } from "@/lib/auth/session";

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

  const result = await applyJodiFlip({ gameId, userId, index: parsed.data.index });
  if (!result.ok) {
    return NextResponse.json({ error: result.reason }, { status: 409 });
  }
  return NextResponse.json({ ok: true });
}
