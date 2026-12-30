import { NextResponse } from "next/server";
import { groupsCol, playersCol } from "@/lib/db/collections";
import { normalizeAreaKey } from "@/lib/rules/area";
import { buildLeaderboardForUserIds } from "@/lib/engine/globalLeaderboard";
import { joinByAreaSchema } from "@/lib/validation";

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = joinByAreaSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "invalid_area" }, { status: 400 });

  const areaKey = normalizeAreaKey(parsed.data.area);
  const group = await (await groupsCol()).findOne({ areaKey });
  if (!group) {
    return NextResponse.json({ overall: [], garam: [], connect4: [], jodi: [] });
  }

  const players = await (await playersCol()).find({ groupId: group._id }).toArray();
  const userIds = players.map((p) => p.userId);
  const leaderboard = await buildLeaderboardForUserIds(userIds);
  return NextResponse.json(leaderboard);
}
