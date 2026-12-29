import { NextResponse } from "next/server";
import { resolveLazyExpiry } from "@/lib/engine/expiry";
import { buildLeaderboard } from "@/lib/engine/leaderboard";

export async function GET(_request: Request, context: { params: Promise<{ groupId: string }> }) {
  const { groupId } = await context.params;
  try {
    const { group } = await resolveLazyExpiry(groupId);
    const leaderboard = await buildLeaderboard(groupId, group.weekStartedAt);
    return NextResponse.json({ leaderboard });
  } catch {
    return NextResponse.json({ error: "Group not found" }, { status: 404 });
  }
}
