import { coresCol, holdsCol, usersCol } from "@/lib/db/collections";
import { atomicLetGo } from "@/lib/db/atomicActions";
import { resolveLetGo } from "@/lib/rules/points";
import { resolveLazyExpiry } from "./expiry";
import { applyMeltConsequences } from "./meltConsequences";
import type { PlayerDoc } from "@/types/domain";

export type LetGoResult =
  | { ok: true; outcome: "safe"; points: number; heldSeconds: number; isPractice: boolean }
  | { ok: true; outcome: "melted"; isPractice: boolean }
  | { ok: false; reason: "not_holding" };

/** Rule 5 (LET GO). */
export async function letGo(opts: { groupId: string; player: PlayerDoc }): Promise<LetGoResult> {
  const now = new Date();
  const { core } = await resolveLazyExpiry(opts.groupId);

  if (core.state !== "held" || core.holderId !== opts.player._id || !core.heldAt || !core.meltAt) {
    return { ok: false, reason: "not_holding" };
  }

  const resolved = resolveLetGo({
    heldAt: core.heldAt,
    letGoAt: now,
    meltAt: core.meltAt,
    isPractice: core.isPracticeHold,
  });

  const cores = await coresCol();
  const updated = await atomicLetGo(cores, {
    groupId: opts.groupId,
    expectedHolderId: opts.player._id,
    now,
    outcome: resolved.outcome,
    points: resolved.points,
  });

  if (!updated) {
    // Lost the race to a concurrent lazy-melt check (e.g. the poll loop).
    return { ok: false, reason: "not_holding" };
  }

  if (resolved.outcome === "melted") {
    await applyMeltConsequences(opts.groupId, now);
    return { ok: true, outcome: "melted", isPractice: core.isPracticeHold };
  }

  const holds = await holdsCol();
  await holds.updateOne(
    { groupId: opts.groupId, playerId: opts.player._id, endedAt: null },
    { $set: { endedAt: now, outcome: "safe", points: resolved.points } },
  );

  const users = await usersCol();
  await users.updateOne({ _id: opts.player.userId }, { $inc: { garamPoints: resolved.points } });

  return { ok: true, outcome: "safe", points: resolved.points, heldSeconds: resolved.heldSeconds, isPractice: core.isPracticeHold };
}
