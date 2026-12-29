import { holdsCol, playersCol } from "@/lib/db/collections";

export interface LeaderboardEntry {
  playerId: string;
  nickname: string;
  points: number;
}

export interface LongestHold {
  nickname: string;
  heldSeconds: number;
}

export interface MeltedEntry {
  nickname: string;
  count: number;
}

export interface LeaderboardView {
  weekStartedAt: string;
  points: LeaderboardEntry[];
  longestSafeHold: LongestHold | null;
  meltedIt: MeltedEntry[];
}

/** Rule screen 6: this week's (Monday-Monday IST) saved points and longest safe hold, plus who melted it. */
export async function buildLeaderboard(groupId: string, weekStartedAt: Date): Promise<LeaderboardView> {
  const holds = await holdsCol();
  const players = await playersCol();

  const weekHolds = await holds.find({ groupId, startedAt: { $gte: weekStartedAt }, endedAt: { $ne: null } }).toArray();
  const playerDocs = await players.find({ groupId }).toArray();
  const nicknameById = new Map(playerDocs.map((p) => [p._id, p.nickname]));

  const pointsByPlayer = new Map<string, number>();
  let longest: { playerId: string; heldSeconds: number } | null = null;
  const meltsByPlayer = new Map<string, number>();

  for (const hold of weekHolds) {
    if (hold.outcome === "safe") {
      pointsByPlayer.set(hold.playerId, (pointsByPlayer.get(hold.playerId) ?? 0) + hold.points);
      const heldSeconds = hold.endedAt ? (hold.endedAt.getTime() - hold.startedAt.getTime()) / 1000 : 0;
      if (!longest || heldSeconds > longest.heldSeconds) {
        longest = { playerId: hold.playerId, heldSeconds };
      }
    } else if (hold.outcome === "melted") {
      meltsByPlayer.set(hold.playerId, (meltsByPlayer.get(hold.playerId) ?? 0) + 1);
    }
  }

  const points: LeaderboardEntry[] = Array.from(pointsByPlayer.entries())
    .map(([playerId, pts]) => ({ playerId, nickname: nicknameById.get(playerId) ?? "Someone", points: pts }))
    .sort((a, b) => b.points - a.points);

  const meltedIt: MeltedEntry[] = Array.from(meltsByPlayer.entries())
    .map(([playerId, count]) => ({ nickname: nicknameById.get(playerId) ?? "Someone", count }))
    .sort((a, b) => b.count - a.count);

  return {
    weekStartedAt: weekStartedAt.toISOString(),
    points,
    longestSafeHold: longest ? { nickname: nicknameById.get(longest.playerId) ?? "Someone", heldSeconds: longest.heldSeconds } : null,
    meltedIt,
  };
}
