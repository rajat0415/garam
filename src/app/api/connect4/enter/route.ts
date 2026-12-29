import { NextResponse } from "next/server";
import { joinByAreaSchema } from "@/lib/validation";
import { findOrJoinC4Game } from "@/lib/engine/connect4";
import { ensureC4UserId } from "@/lib/auth/c4session";

/** Matches the caller into a Connect 4 game for their area -- see findOrJoinC4Game. */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = joinByAreaSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  }

  const userId = await ensureC4UserId();
  const result = await findOrJoinC4Game({ area: parsed.data.area, nickname: parsed.data.nickname, userId });

  return NextResponse.json({ gameId: result.gameId });
}
