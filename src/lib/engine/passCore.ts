import { coresCol, passLinksCol } from "@/lib/db/collections";
import { atomicPass } from "@/lib/db/atomicActions";
import { computeLinkExpiry } from "@/lib/rules/passLink";
import { resolveLazyExpiry } from "./expiry";
import { newId, shortCode } from "@/lib/auth/ids";
import type { PlayerDoc } from "@/types/domain";

export type PassResult = { ok: true; token: string } | { ok: false; reason: "not_waiting_to_pass" };

/** Rule 6 (PASS): creates a single-use link and marks the core as sent. */
export async function passCore(opts: { groupId: string; player: PlayerDoc; isResend: boolean }): Promise<PassResult> {
  const now = new Date();
  const { core } = await resolveLazyExpiry(opts.groupId);

  if (core.state !== "waiting_to_pass" || core.holderId !== opts.player._id) {
    return { ok: false, reason: "not_waiting_to_pass" };
  }

  const passLinks = await passLinksCol();
  const linkId = newId();
  const token = shortCode(16);
  await passLinks.insertOne({
    _id: linkId,
    groupId: opts.groupId,
    token,
    fromPlayerId: opts.player._id,
    status: "pending",
    createdAt: now,
    expiresAt: computeLinkExpiry(now, opts.isResend),
    claimedByPlayerId: null,
    claimedAt: null,
    isResend: opts.isResend,
  });

  const cores = await coresCol();
  const updated = await atomicPass(cores, { groupId: opts.groupId, expectedHolderId: opts.player._id, passLinkId: linkId, now });
  if (!updated) {
    await passLinks.updateOne({ _id: linkId }, { $set: { status: "expired" } });
    return { ok: false, reason: "not_waiting_to_pass" };
  }

  return { ok: true, token };
}
