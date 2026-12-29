import { groupsCol, holdsCol, passLinksCol, playersCol, streakDaysCol } from "@/lib/db/collections";
import { istDayKey } from "@/lib/rules/streak";

export interface PlayersPerDay {
  day: string; // IST day key
  newPlayers: number;
}

export interface GroupMetrics {
  groupId: string;
  name: string;
  area: string;
  createdAt: Date;
  streakDay: number;
  members: number;
  activeMembers: number; // not leftAt
  holds: number;
  melts: number;
  meltRate: number; // melts / holds, 0 if no holds
  linksSent: number;
  linksClaimed: number;
  avgTimeToTakeMs: number | null;
  streakHistory: Array<{ dayNumber: number; result: "met" | "missed" | null; distinctHolders: number }>;
}

export interface AdminMetrics {
  generatedAt: string;
  totals: {
    groups: number;
    players: number;
    activePlayers: number;
    holds: number;
    melts: number;
    meltRate: number;
    linksSent: number;
    linksClaimed: number;
    avgTimeToTakeMs: number | null;
  };
  playersPerDay: PlayersPerDay[];
  retention: {
    // of players who joined 3+ days ago, % with at least one hold in the last 3 days
    day3RetentionPct: number | null;
  };
  groups: GroupMetrics[];
}

export async function buildAdminMetrics(): Promise<AdminMetrics> {
  const now = new Date();
  const [groups, players, holds, passLinks, streakDays] = await Promise.all([
    (await groupsCol()).find({}).toArray(),
    (await playersCol()).find({}).toArray(),
    (await holdsCol()).find({}).toArray(),
    (await passLinksCol()).find({}).toArray(),
    (await streakDaysCol()).find({}).toArray(),
  ]);

  const holdsByGroup = new Map<string, typeof holds>();
  for (const hold of holds) {
    const list = holdsByGroup.get(hold.groupId) ?? [];
    list.push(hold);
    holdsByGroup.set(hold.groupId, list);
  }

  const playersByGroup = new Map<string, typeof players>();
  for (const player of players) {
    const list = playersByGroup.get(player.groupId) ?? [];
    list.push(player);
    playersByGroup.set(player.groupId, list);
  }

  const linksByGroup = new Map<string, typeof passLinks>();
  for (const link of passLinks) {
    const list = linksByGroup.get(link.groupId) ?? [];
    list.push(link);
    linksByGroup.set(link.groupId, list);
  }

  const streakDaysByGroup = new Map<string, typeof streakDays>();
  for (const day of streakDays) {
    const list = streakDaysByGroup.get(day.groupId) ?? [];
    list.push(day);
    streakDaysByGroup.set(day.groupId, list);
  }

  const groupMetrics: GroupMetrics[] = groups.map((group) => {
    const groupHolds = holdsByGroup.get(group._id) ?? [];
    const groupPlayers = playersByGroup.get(group._id) ?? [];
    const groupLinks = linksByGroup.get(group._id) ?? [];
    const groupStreakDays = (streakDaysByGroup.get(group._id) ?? []).sort((a, b) => a.dayNumber - b.dayNumber);

    const melts = groupHolds.filter((h) => h.outcome === "melted").length;
    const claimedLinks = groupLinks.filter((l) => l.claimedAt);
    const claimTimes = claimedLinks.map((l) => l.claimedAt!.getTime() - l.createdAt.getTime());
    const avgTimeToTakeMs = claimTimes.length > 0 ? claimTimes.reduce((a, b) => a + b, 0) / claimTimes.length : null;

    return {
      groupId: group._id,
      name: group.name,
      area: group.area,
      createdAt: group.createdAt,
      streakDay: group.streakDay,
      members: groupPlayers.length,
      activeMembers: groupPlayers.filter((p) => !p.leftAt).length,
      holds: groupHolds.length,
      melts,
      meltRate: groupHolds.length > 0 ? melts / groupHolds.length : 0,
      linksSent: groupLinks.length,
      linksClaimed: claimedLinks.length,
      avgTimeToTakeMs,
      streakHistory: groupStreakDays.map((d) => ({
        dayNumber: d.dayNumber,
        result: d.result,
        distinctHolders: d.distinctHolders.length,
      })),
    };
  });

  const playersPerDayMap = new Map<string, number>();
  for (const player of players) {
    const key = istDayKey(player.joinedAt);
    playersPerDayMap.set(key, (playersPerDayMap.get(key) ?? 0) + 1);
  }
  const playersPerDay = Array.from(playersPerDayMap.entries())
    .map(([day, newPlayers]) => ({ day, newPlayers }))
    .sort((a, b) => (a.day < b.day ? -1 : 1));

  const threeDaysMs = 3 * 24 * 60 * 60 * 1000;
  const eligiblePlayers = players.filter((p) => now.getTime() - p.joinedAt.getTime() >= threeDaysMs);
  const activeHolderIdsLast3Days = new Set(
    holds.filter((h) => now.getTime() - h.startedAt.getTime() <= threeDaysMs).map((h) => h.playerId),
  );
  const day3RetentionPct =
    eligiblePlayers.length > 0
      ? (eligiblePlayers.filter((p) => activeHolderIdsLast3Days.has(p._id)).length / eligiblePlayers.length) * 100
      : null;

  const totalMelts = holds.filter((h) => h.outcome === "melted").length;
  const totalClaimed = passLinks.filter((l) => l.claimedAt);
  const totalClaimTimes = totalClaimed.map((l) => l.claimedAt!.getTime() - l.createdAt.getTime());

  return {
    generatedAt: now.toISOString(),
    totals: {
      groups: groups.length,
      players: players.length,
      activePlayers: players.filter((p) => !p.leftAt).length,
      holds: holds.length,
      melts: totalMelts,
      meltRate: holds.length > 0 ? totalMelts / holds.length : 0,
      linksSent: passLinks.length,
      linksClaimed: totalClaimed.length,
      avgTimeToTakeMs:
        totalClaimTimes.length > 0 ? totalClaimTimes.reduce((a, b) => a + b, 0) / totalClaimTimes.length : null,
    },
    playersPerDay,
    retention: { day3RetentionPct },
    groups: groupMetrics.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()),
  };
}
