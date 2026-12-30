import { NextResponse } from "next/server";
import { findOrJoinJodiGame } from "@/lib/engine/jodi";
import { currentUserId } from "@/lib/auth/session";

/** Matches the caller into a Jodi game (global matchmaking, not area-based) -- see findOrJoinJodiGame. */
export async function POST() {
  const userId = await currentUserId();
  if (!userId) {
    return NextResponse.json({ error: "not_signed_in" }, { status: 401 });
  }

  try {
    const result = await findOrJoinJodiGame({ userId });
    return NextResponse.json({ gameId: result.gameId });
  } catch {
    return NextResponse.json({ error: "nickname_required" }, { status: 409 });
  }
}
