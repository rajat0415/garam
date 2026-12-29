import { coresCol, holdsCol, passLinksCol, playersCol } from "@/lib/db/collections";
import { atomicClaimPassLink, atomicTakeFreeCore, atomicTakeViaLink } from "@/lib/db/atomicActions";
import { computeHeatLevel, pickMeltSeconds } from "@/lib/rules/heat";
import { resolveLazyExpiry } from "./expiry";
import { checkTakeCooldown } from "./cooldownCheck";
import { newId } from "@/lib/auth/ids";
import type { PlayerDoc } from "@/types/domain";

export type TakeResult =
  | { ok: true; isPractice: boolean }
  | { ok: false; reason: "melt_cooldown" | "retake_cooldown" | "core_not_available" | "invalid_link" };

/**
 * Rule 3 (TAKE) + rule 6 (claiming via a pass link). The melt deadline
 * picked here is written straight to the DB and never returned to the
 * caller -- the server is the only thing that ever knows it.
 */
export async function takeCore(opts: { groupId: string; player: PlayerDoc; passToken?: string }): Promise<TakeResult> {
  const now = new Date();
  const { group, core } = await resolveLazyExpiry(opts.groupId);

  const blocked = await checkTakeCooldown({ groupId: opts.groupId, player: opts.player, now });
  if (blocked) return { ok: false, reason: blocked };

  const cores = await coresCol();
  const isPractice = !opts.player.firstHoldDone;
  const heat = computeHeatLevel({ streakDay: group.streakDay, lastMeltedAt: core.lastMeltedAt, now });
  const meltSeconds = pickMeltSeconds(heat);
  const meltAt = new Date(now.getTime() + meltSeconds * 1000);

  let updatedCore;
  if (opts.passToken) {
    const passLinks = await passLinksCol();
    const link = await passLinks.findOne({ token: opts.passToken, groupId: opts.groupId });
    if (!link || link.status !== "pending") return { ok: false, reason: "invalid_link" };

    const claimed = await atomicClaimPassLink(passLinks, { token: opts.passToken, claimedByPlayerId: opts.player._id, now });
    if (!claimed) return { ok: false, reason: "invalid_link" };

    updatedCore = await atomicTakeViaLink(cores, {
      groupId: opts.groupId,
      passLinkId: link._id,
      playerId: opts.player._id,
      meltAt,
      now,
      isPractice,
    });
    if (!updatedCore) return { ok: false, reason: "core_not_available" };
  } else {
    updatedCore = await atomicTakeFreeCore(cores, {
      groupId: opts.groupId,
      playerId: opts.player._id,
      meltAt,
      now,
      isPractice,
    });
    if (!updatedCore) return { ok: false, reason: "core_not_available" };
  }

  const holds = await holdsCol();
  await holds.insertOne({
    _id: newId(),
    groupId: opts.groupId,
    playerId: opts.player._id,
    startedAt: now,
    endedAt: null,
    outcome: null,
    points: 0,
    meltAt,
    isPractice,
    streakDayAtStart: group.streakDay,
  });

  const players = await playersCol();
  if (isPractice) {
    await players.updateOne({ _id: opts.player._id }, { $set: { firstHoldDone: true } });
  }

  return { ok: true, isPractice };
}
