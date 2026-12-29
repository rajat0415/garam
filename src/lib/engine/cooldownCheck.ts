import { holdsCol, playersCol } from "@/lib/db/collections";
import { canPlayerTakeCore, isOnMeltCooldown } from "@/lib/rules/cooldown";
import type { PlayerDoc } from "@/types/domain";

export type TakeBlockedReason = "melt_cooldown" | "retake_cooldown" | null;

/** Rules 9 + 11's cooldown gate, checked before every TAKE. */
export async function checkTakeCooldown(opts: { groupId: string; player: PlayerDoc; now: Date }): Promise<TakeBlockedReason> {
  if (isOnMeltCooldown(opts.player.cooldownUntil, opts.now)) {
    return "melt_cooldown";
  }

  const holds = await holdsCol();
  const players = await playersCol();

  const lastHold = await holds.findOne(
    { groupId: opts.groupId, playerId: opts.player._id, endedAt: { $ne: null } },
    { sort: { endedAt: -1 } },
  );
  // No prior hold: nothing to cool down from (covers first-ever / practice hold).
  if (!lastHold || !lastHold.endedAt) return null;

  const since = await holds
    .find({ groupId: opts.groupId, startedAt: { $gt: lastHold.endedAt } })
    .toArray();
  const distinctHoldersSinceLastHold = new Set(since.map((h) => h.playerId));

  const totalJoinedPlayers = await players.countDocuments({ groupId: opts.groupId, leftAt: null });

  const allowed = canPlayerTakeCore({
    playerId: opts.player._id,
    totalJoinedPlayers,
    distinctHoldersSinceLastHold,
  });
  return allowed ? null : "retake_cooldown";
}
