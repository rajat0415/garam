import { NextResponse } from "next/server";
import { joinByAreaSchema } from "@/lib/validation";
import { findOrJoinPaanchGame } from "@/lib/engine/paanch";
import { currentUserId } from "@/lib/auth/session";

/** Matches the caller into a Paanch game -- area-scoped matchmaking, like GARAM (see findOrJoinPaanchGame). */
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
    const result = await findOrJoinPaanchGame({ userId, area: parsed.data.area });
    return NextResponse.json({ gameId: result.gameId });
  } catch {
    return NextResponse.json({ error: "nickname_required" }, { status: 409 });
  }
}
