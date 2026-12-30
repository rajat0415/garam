import { NextResponse } from "next/server";
import { findOrJoinC4Game } from "@/lib/engine/connect4";
import { currentUserId } from "@/lib/auth/session";

/** Matches the caller into a Connect 4 game -- global matchmaking, not area-based (see findOrJoinC4Game). */
export async function POST() {
  const userId = await currentUserId();
  if (!userId) {
    return NextResponse.json({ error: "not_signed_in" }, { status: 401 });
  }

  try {
    const result = await findOrJoinC4Game({ userId });
    return NextResponse.json({ gameId: result.gameId });
  } catch {
    return NextResponse.json({ error: "nickname_required" }, { status: 409 });
  }
}
