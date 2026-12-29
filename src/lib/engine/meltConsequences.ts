import { groupsCol, holdsCol, streakDaysCol } from "@/lib/db/collections";
import { applyShieldToMelt } from "@/lib/rules/shield";

/**
 * Rule 11 (MELT consequences) + rule 12 (shield). Finds the still-open hold
 * for this group, closes it as melted, and either absorbs the melt with a
 * shield or resets the streak to Day 1. The core itself is freed again
 * immediately (see newCoreDelayMs) and anyone, including whoever just
 * melted it, can take it right away -- there's no holder cooldown.
 * Shared by the explicit LET GO (too late) and lazy melt-detection paths.
 */
export async function applyMeltConsequences(groupId: string, now: Date): Promise<void> {
  const groups = await groupsCol();
  const holds = await holdsCol();
  const streakDays = await streakDaysCol();

  const group = await groups.findOne({ _id: groupId });
  if (!group) return;

  const openHold = await holds.findOne({ groupId, endedAt: null }, { sort: { startedAt: -1 } });
  if (openHold) {
    await holds.updateOne({ _id: openHold._id }, { $set: { endedAt: now, outcome: "melted", points: 0 } });
  }

  const { absorbed, shieldAvailable } = applyShieldToMelt(group.shieldAvailable);
  if (absorbed) {
    await groups.updateOne({ _id: groupId }, { $set: { shieldAvailable } });
    return;
  }

  await groups.updateOne({ _id: groupId }, { $set: { streakDay: 1, streakDayStartedAt: now } });
  await streakDays.updateOne(
    { groupId, dayNumber: group.streakDay },
    { $set: { endedAt: now, result: "missed" } },
  );
}
