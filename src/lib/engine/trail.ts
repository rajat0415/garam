import { holdsCol, playersCol } from "@/lib/db/collections";

export interface TrailEntry {
  nickname: string;
  area: string;
  outcome: "safe" | "melted" | "holding";
  points: number;
  at: string;
}

/**
 * Rule screen 7: the order of people and areas the core passed through. A
 * simple list for now; `area` per entry is what a future map view would plot.
 */
export async function buildTrail(groupId: string, limit = 100): Promise<TrailEntry[]> {
  const holds = await holdsCol();
  const players = await playersCol();

  const rows = await holds.find({ groupId }).sort({ startedAt: -1 }).limit(limit).toArray();
  const playerIds = Array.from(new Set(rows.map((r) => r.playerId)));
  const playerDocs = await players.find({ _id: { $in: playerIds } }).toArray();
  const byId = new Map(playerDocs.map((p) => [p._id, p]));

  return rows.map((r) => {
    const player = byId.get(r.playerId);
    return {
      nickname: player?.nickname ?? "Someone",
      area: player?.area ?? "",
      outcome: r.outcome ?? "holding",
      points: r.points,
      at: r.startedAt.toISOString(),
    };
  });
}
