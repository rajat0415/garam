import { coresCol, groupsCol, passLinksCol, streakDaysCol } from "@/lib/db/collections";
import {
  atomicExpireLinkToReturned,
  atomicExpireReturnedToFree,
  atomicFreeAfterHolderTimeout,
  atomicFreeAfterMeltDelay,
  atomicLazyMelt,
} from "@/lib/db/atomicActions";
import {
  computeLinkExpiry,
  computeNewCoreAvailableAt,
  evaluateStreakDay,
  hasMeltedByNow,
  isLinkExpired,
  istDayKey,
  istMidnightBoundaryCrossed,
  nextDayNumber,
  needsWeeklyReset,
  currentWeekStart,
  shouldEarnShield,
} from "@/lib/rules";
import { GARAM_CONFIG } from "@/lib/config";
import { newId } from "@/lib/auth/ids";
import { applyMeltConsequences } from "./meltConsequences";
import { activePlayersCount, distinctHoldersSince } from "./streakStats";
import type { CoreDoc, GroupDoc } from "@/types/domain";

/**
 * Runs every lazy-expiry check this app relies on instead of cron: melt
 * detection, pass-link + holder timeouts, streak midnight rollover, weekly
 * leaderboard reset, and shield accrual. Safe to call on every page load and
 * every action; each step is a no-op once already resolved.
 */
export async function resolveLazyExpiry(groupId: string): Promise<{ group: GroupDoc; core: CoreDoc }> {
  const now = new Date();
  const cores = await coresCol();
  const groups = await groupsCol();

  let core = await cores.findOne({ _id: groupId });
  let group = await groups.findOne({ _id: groupId });
  if (!core || !group) {
    throw new Error("Group not found");
  }

  // 1. A held core whose secret melt deadline has passed melts, even if
  //    nobody is looking (closing the page never stops the clock).
  if (core.state === "held" && hasMeltedByNow({ meltAt: core.meltAt!, now, isPractice: core.isPracticeHold, heldAt: core.heldAt! })) {
    const meltedCore = await atomicLazyMelt(cores, { groupId, now });
    if (meltedCore) {
      core = meltedCore;
      await applyMeltConsequences(groupId, now);
      group = (await groups.findOne({ _id: groupId }))!;
    }
  }

  // 2. A melted core becomes free again after its cooldown delay.
  if (core.state === "melted" && core.lastMeltedAt) {
    const availableAt = computeNewCoreAvailableAt(core.lastMeltedAt);
    if (now >= availableAt) {
      const freed = await atomicFreeAfterMeltDelay(cores, { groupId, now });
      if (freed) core = freed;
    }
  }

  // 3. An unclaimed fresh pass link (2h) returns to the sender, hotter.
  if (core.state === "sent" && core.activePassLinkId) {
    const passLinks = await passLinksCol();
    const link = await passLinks.findOne({ _id: core.activePassLinkId });
    if (link && isLinkExpired(link.expiresAt, now)) {
      await passLinks.updateOne({ _id: link._id, status: "pending" }, { $set: { status: "expired" } });
      const returned = await atomicExpireLinkToReturned(cores, { groupId, now });
      if (returned) core = returned;
    }
  }

  // 4. A returned link's 1h resend window lapsing frees the core for anyone.
  if (core.state === "waiting_to_pass" && core.returnedAwaitingResend && core.returnedAt) {
    const resendExpiry = computeLinkExpiry(core.returnedAt, true);
    if (now >= resendExpiry) {
      const freed = await atomicExpireReturnedToFree(cores, { groupId, now });
      if (freed) core = freed;
    }
  }

  // 5. A fresh waiting_to_pass (never sent) that sits for 2h frees the core.
  if (core.state === "waiting_to_pass" && !core.returnedAwaitingResend && core.waitingToPassSince) {
    const timeout = new Date(core.waitingToPassSince.getTime() + GARAM_CONFIG.holdPassTimeoutMs);
    if (now >= timeout) {
      const freed = await atomicFreeAfterHolderTimeout(cores, { groupId, now });
      if (freed) core = freed;
    }
  }

  // 6. Streak midnight rollover (Asia/Kolkata).
  const lastDayKey = istDayKey(group.streakDayStartedAt);
  if (istMidnightBoundaryCrossed(lastDayKey, now)) {
    group = await rollStreakDay(group, now);
  }

  // 7. Weekly leaderboard reset (Monday IST).
  if (needsWeeklyReset(group.weekStartedAt, now)) {
    await groups.updateOne({ _id: groupId }, { $set: { weekStartedAt: currentWeekStart(now) } });
    group = (await groups.findOne({ _id: groupId }))!;
  }

  // 8. Shield accrual.
  if (shouldEarnShield({ shieldAvailable: group.shieldAvailable, shieldEarnedAt: group.shieldEarnedAt, groupCreatedAt: group.createdAt, now })) {
    await groups.updateOne({ _id: groupId }, { $set: { shieldAvailable: true, shieldEarnedAt: now } });
    group = (await groups.findOne({ _id: groupId }))!;
  }

  return { group, core };
}

async function rollStreakDay(group: GroupDoc, now: Date): Promise<GroupDoc> {
  const groups = await groupsCol();
  const streakDays = await streakDaysCol();

  const dayStart = group.streakDayStartedAt;
  const [distinctHolders, activePlayersLast3Days] = await Promise.all([
    distinctHoldersSince(group._id, dayStart),
    activePlayersCount(group._id, now),
  ]);

  const result = evaluateStreakDay({
    day: group.streakDay,
    distinctHolders: distinctHolders.size,
    activePlayersLast3Days,
  });

  await streakDays.updateOne(
    { groupId: group._id, dayNumber: group.streakDay },
    {
      $set: { endedAt: now, result, distinctHolders: Array.from(distinctHolders) },
      $setOnInsert: { _id: newId(), startedAt: dayStart },
    },
    { upsert: true },
  );

  const newDayNumber = nextDayNumber(group.streakDay, result);
  await groups.updateOne({ _id: group._id }, { $set: { streakDay: newDayNumber, streakDayStartedAt: now } });
  await streakDays.insertOne({
    _id: newId(),
    groupId: group._id,
    dayNumber: newDayNumber,
    startedAt: now,
    endedAt: null,
    result: null,
    distinctHolders: [],
  });

  return (await groups.findOne({ _id: group._id }))!;
}
