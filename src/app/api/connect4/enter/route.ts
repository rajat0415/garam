import { NextResponse } from "next/server";
import { joinByAreaSchema } from "@/lib/validation";
import { findOrJoinC4Game } from "@/lib/engine/connect4";
import { currentUserId } from "@/lib/auth/session";

/** Matches the caller into a Connect 4 game for their area -- see findOrJoinC4Game. */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = joinByAreaSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  }

  const userId = await currentUserId();
  if (!userId) {
    return NextResponse.json({ error: "not_signed_in" }, { status: 401 });
  }

  try {
    const result = await findOrJoinC4Game({ area: parsed.data.area, userId });
    return NextResponse.json({ gameId: result.gameId });
  } catch {
    return NextResponse.json({ error: "nickname_required" }, { status: 409 });
  }
}
