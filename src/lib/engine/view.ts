import { holdsCol, playersCol } from "@/lib/db/collections";
import { computeHeatLevel, displayHeat } from "@/lib/rules/heat";
import { msUntilNextMidnightIST } from "@/lib/rules/streak";
import { todaysStreakProgress } from "./streakStats";
import type { CoreDoc, GroupDoc } from "@/types/domain";

export interface RecentPass {
  nickname: string;
  area: string;
  outcome: "safe" | "melted" | "holding";
  at: string;
}

/**
 * The only shape of game state ever sent to the browser. Never include
 * core.meltAt (the secret melt deadline) -- that is the one rule this
 * function exists to enforce.
 */
export interface GroupView {
  groupId: string;
  name: string;
  area: string;
  inviteCode: string;
  streakDay: number;
  shieldAvailable: boolean;
  morePeopleNeeded: number;
  distinctPlayersToday: number;
  requiredPlayersToday: number;
  msToMidnight: number;
  recentPasses: RecentPass[];
  core: {
    state: CoreDoc["state"];
    holderId: string | null;
    holderNickname: string | null;
    isYou: boolean;
    heldAt: string | null;
    heatHint: number;
    pendingPoints: number | null;
    isPractice: boolean;
    returnedAwaitingResend: boolean;
  };
}

export async function buildGroupView(group: GroupDoc, core: CoreDoc, viewerPlayerId: string | null): Promise<GroupView> {
  const now = new Date();
  const players = await playersCol();
  let holderNickname: string | null = null;
  if (core.holderId) {
    const holder = await players.findOne({ _id: core.holderId });
    holderNickname = holder?.nickname ?? null;
  }

  const trueHeat = computeHeatLevel({ streakDay: group.streakDay, lastMeltedAt: core.lastMeltedAt, now });
  const progress = await todaysStreakProgress(group, now);
  const recentPasses = await buildRecentPasses(group._id);

  return {
    groupId: group._id,
    name: group.name,
    area: group.area,
    inviteCode: group.inviteCode,
    streakDay: group.streakDay,
    shieldAvailable: group.shieldAvailable,
    morePeopleNeeded: progress.moreNeeded,
    distinctPlayersToday: progress.distinctToday,
    requiredPlayersToday: progress.required,
    msToMidnight: msUntilNextMidnightIST(now),
    recentPasses,
    core: {
      state: core.state,
      holderId: core.holderId,
      holderNickname,
      isYou: viewerPlayerId !== null && core.holderId === viewerPlayerId,
      heldAt: core.heldAt ? core.heldAt.toISOString() : null,
      heatHint: displayHeat(trueHeat),
      pendingPoints: core.state === "waiting_to_pass" && core.holderId === viewerPlayerId ? core.pointsPendingSave : null,
      isPractice: core.isPracticeHold,
      returnedAwaitingResend: core.returnedAwaitingResend,
    },
  };
}

async function buildRecentPasses(groupId: string, limit = 5): Promise<RecentPass[]> {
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
      at: r.startedAt.toISOString(),
    };
  });
}
