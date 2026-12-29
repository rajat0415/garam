import { NextResponse } from "next/server";
import { buildGlobalLeaderboard } from "@/lib/engine/globalLeaderboard";

export async function GET() {
  const leaderboard = await buildGlobalLeaderboard();
  return NextResponse.json(leaderboard);
}
