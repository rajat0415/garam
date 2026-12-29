import { holdsCol, playersCol } from "@/lib/db/collections";
import { requiredDistinctPlayers } from "@/lib/rules/streak";
import { GARAM_CONFIG } from "@/lib/config";
import type { GroupDoc } from "@/types/domain";

/**
 * Distinct players who took a turn (any outcome -- safe or melted) since
 * `since`. This is what counts toward a streak day's "different people
 * needed" target: showing up and holding counts as participating, even if
 * the hold later melted (rule 11 already punishes the melt itself).
 */
export async function distinctHoldersSince(groupId: string, since: Date): Promise<Set<string>> {
  const holds = await holdsCol();
  const rows = await holds.find({ groupId, startedAt: { $gte: since } }).toArray();
  return new Set(rows.map((h) => h.playerId));
}

/** Players who have held the core at least once in the last 3 days, floored by total joined players. */
export async function activePlayersCount(groupId: string, now: Date): Promise<number> {
  const holds = await holdsCol();
  const players = await playersCol();
  const activeWindowStart = new Date(now.getTime() - GARAM_CONFIG.streak.activeWindowMs);
  const rows = await holds.find({ groupId, startedAt: { $gte: activeWindowStart } }).toArray();
  const recentlyActive = new Set(rows.map((h) => h.playerId)).size;
  const totalJoined = await players.countDocuments({ groupId, leftAt: null });
  return Math.max(recentlyActive, totalJoined);
}

export interface TodaysStreakProgress {
  required: number;
  distinctToday: number;
  moreNeeded: number;
}

export async function todaysStreakProgress(group: GroupDoc, now: Date): Promise<TodaysStreakProgress> {
  const [holders, active] = await Promise.all([
    distinctHoldersSince(group._id, group.streakDayStartedAt),
    activePlayersCount(group._id, now),
  ]);
  const required = requiredDistinctPlayers({ day: group.streakDay, activePlayersLast3Days: active });
  return { required, distinctToday: holders.size, moreNeeded: Math.max(0, required - holders.size) };
}
