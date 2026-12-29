import { NextResponse } from "next/server";
import { c4MoveSchema } from "@/lib/validation";
import { applyC4Move } from "@/lib/engine/connect4";
import { currentC4UserId } from "@/lib/auth/c4session";

export async function POST(request: Request, context: { params: Promise<{ gameId: string }> }) {
  const { gameId } = await context.params;
  const userId = await currentC4UserId();
  if (!userId) {
    return NextResponse.json({ error: "Join a game first" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = c4MoveSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  }

  const result = await applyC4Move({ gameId, userId, col: parsed.data.col });
  if (!result.ok) {
    return NextResponse.json({ error: result.reason }, { status: 409 });
  }
  return NextResponse.json({ ok: true });
}
