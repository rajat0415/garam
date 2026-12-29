import { holdsCol, playersCol } from "@/lib/db/collections";
import { canPlayerTakeCore } from "@/lib/rules/cooldown";
import type { PlayerDoc } from "@/types/domain";

export type TakeBlockedReason = "retake_cooldown" | null;

/**
 * Rule 9's cooldown gate, checked before every TAKE. Only a player's last
 * *safe* hold starts this cooldown -- a melt wipes the slate for that
 * player (rule 11: anyone, including whoever just melted it, can take the
 * core again right away).
 */
export async function checkTakeCooldown(opts: { groupId: string; player: PlayerDoc }): Promise<TakeBlockedReason> {
  const holds = await holdsCol();
  const players = await playersCol();

  const lastHold = await holds.findOne(
    { groupId: opts.groupId, playerId: opts.player._id, outcome: "safe" },
    { sort: { endedAt: -1 } },
  );
  // No prior safe hold: nothing to cool down from (covers first-ever /
  // practice hold, and a player whose last hold melted).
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
