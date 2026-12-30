import { NextResponse } from "next/server";
import { jodiEnterSchema } from "@/lib/validation";
import { findOrJoinJodiGame } from "@/lib/engine/jodi";
import { currentUserId } from "@/lib/auth/session";

/** Matches the caller into a Jodi game (global matchmaking, not area-based), or a solo bot match -- see findOrJoinJodiGame. */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = jodiEnterSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  }

  const userId = await currentUserId();
  if (!userId) {
    return NextResponse.json({ error: "not_signed_in" }, { status: 401 });
  }

  try {
    const result = await findOrJoinJodiGame({
      userId,
      vsComputer: parsed.data.vsComputer,
      botDifficulty: parsed.data.botDifficulty,
    });
    return NextResponse.json({ gameId: result.gameId });
  } catch {
    return NextResponse.json({ error: "nickname_required" }, { status: 409 });
  }
}
