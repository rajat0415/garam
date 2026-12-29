import type { CoreDoc, CoreState, PassLinkDoc } from "@/types/domain";

/**
 * The minimal shape of a MongoDB Collection this module needs. Matches the
 * real driver's signature closely enough that production code can pass a
 * real `Collection<T>` and tests can pass a lightweight fake with identical
 * atomic (single-document, check-and-set) semantics.
 */
export interface AtomicCollection<T> {
  findOneAndUpdate(
    filter: Record<string, unknown>,
    update: Record<string, unknown>,
    options: { returnDocument: "after" },
  ): Promise<T | null>;
}

/**
 * Atomically moves a core from `free` to `held` by this player. Returns the
 * updated doc on success, or null if someone else took it first (the filter
 * on state:'free' simply won't match anymore -> no document to update).
 *
 * This is the race-safety guarantee: MongoDB's findOneAndUpdate performs the
 * filter-match-and-update as one atomic operation on the storage engine, so
 * two concurrent callers can never both see state:'free' and both win.
 */
export async function atomicTakeFreeCore(
  cores: AtomicCollection<CoreDoc>,
  opts: { groupId: string; playerId: string; meltAt: Date; now: Date; isPractice: boolean },
): Promise<CoreDoc | null> {
  return cores.findOneAndUpdate(
    { _id: opts.groupId, state: "free" as CoreState },
    {
      $set: {
        state: "held",
        holderId: opts.playerId,
        heldAt: opts.now,
        meltAt: opts.meltAt,
        isPracticeHold: opts.isPractice,
        pointsPendingSave: null,
        waitingToPassSince: null,
        updatedAt: opts.now,
      },
    },
    { returnDocument: "after" },
  );
}

/** Taking the core directly off a claimed pass link: sent -> held, by the claimer. */
export async function atomicTakeViaLink(
  cores: AtomicCollection<CoreDoc>,
  opts: { groupId: string; passLinkId: string; playerId: string; meltAt: Date; now: Date; isPractice: boolean },
): Promise<CoreDoc | null> {
  return cores.findOneAndUpdate(
    { _id: opts.groupId, state: "sent" as CoreState, activePassLinkId: opts.passLinkId },
    {
      $set: {
        state: "held",
        holderId: opts.playerId,
        heldAt: opts.now,
        meltAt: opts.meltAt,
        isPracticeHold: opts.isPractice,
        pointsPendingSave: null,
        activePassLinkId: null,
        waitingToPassSince: null,
        updatedAt: opts.now,
      },
    },
    { returnDocument: "after" },
  );
}

/** Rule: closing a browser / page preview never affects the core; only this explicit LET GO call does. */
export async function atomicLetGo(
  cores: AtomicCollection<CoreDoc>,
  opts: { groupId: string; expectedHolderId: string; now: Date; outcome: "safe" | "melted"; points: number },
): Promise<CoreDoc | null> {
  if (opts.outcome === "safe") {
    return cores.findOneAndUpdate(
      { _id: opts.groupId, state: "held" as CoreState, holderId: opts.expectedHolderId },
      {
        $set: {
          state: "waiting_to_pass",
          pointsPendingSave: opts.points,
          waitingToPassSince: opts.now,
          updatedAt: opts.now,
        },
      },
      { returnDocument: "after" },
    );
  }
  return cores.findOneAndUpdate(
    { _id: opts.groupId, state: "held" as CoreState, holderId: opts.expectedHolderId },
    {
      $set: {
        state: "melted",
        holderId: null,
        heldAt: null,
        meltAt: null,
        lastMeltedAt: opts.now,
        pointsPendingSave: null,
        updatedAt: opts.now,
      },
    },
    { returnDocument: "after" },
  );
}

/** Lazily detects a melt that happened since the last check (polling / any read path), without cron. */
export async function atomicLazyMelt(
  cores: AtomicCollection<CoreDoc>,
  opts: { groupId: string; now: Date },
): Promise<CoreDoc | null> {
  return cores.findOneAndUpdate(
    { _id: opts.groupId, state: "held" as CoreState },
    {
      $set: {
        state: "melted",
        holderId: null,
        heldAt: null,
        meltAt: null,
        lastMeltedAt: opts.now,
        pointsPendingSave: null,
        updatedAt: opts.now,
      },
    },
    { returnDocument: "after" },
  );
}

export async function atomicFreeAfterMeltDelay(
  cores: AtomicCollection<CoreDoc>,
  opts: { groupId: string; now: Date },
): Promise<CoreDoc | null> {
  return cores.findOneAndUpdate(
    { _id: opts.groupId, state: "melted" as CoreState },
    { $set: { state: "free", updatedAt: opts.now } },
    { returnDocument: "after" },
  );
}

/**
 * Rule 7: "If a holder never passes for 2 hours, it is also free." This
 * applies to a holder sitting in waiting_to_pass (safely let go, but never
 * hit "Send to a friend") -- not the brief `held` state, whose own melt
 * timer (8-60s) always resolves first.
 */
export async function atomicFreeAfterHolderTimeout(
  cores: AtomicCollection<CoreDoc>,
  opts: { groupId: string; now: Date },
): Promise<CoreDoc | null> {
  return cores.findOneAndUpdate(
    { _id: opts.groupId, state: "waiting_to_pass" as CoreState, returnedAwaitingResend: false },
    {
      $set: {
        state: "free",
        holderId: null,
        pointsPendingSave: null,
        waitingToPassSince: null,
        updatedAt: opts.now,
      },
    },
    { returnDocument: "after" },
  );
}

export async function atomicPass(
  cores: AtomicCollection<CoreDoc>,
  opts: { groupId: string; expectedHolderId: string; passLinkId: string; now: Date },
): Promise<CoreDoc | null> {
  return cores.findOneAndUpdate(
    { _id: opts.groupId, state: "waiting_to_pass" as CoreState, holderId: opts.expectedHolderId },
    {
      $set: {
        state: "sent",
        activePassLinkId: opts.passLinkId,
        waitingToPassSince: null,
        updatedAt: opts.now,
      },
    },
    { returnDocument: "after" },
  );
}

/** Single-use link claim: the first POST to succeed wins, atomically. */
export async function atomicClaimPassLink(
  passLinks: AtomicCollection<PassLinkDoc>,
  opts: { token: string; claimedByPlayerId: string; now: Date },
): Promise<PassLinkDoc | null> {
  return passLinks.findOneAndUpdate(
    { token: opts.token, status: "pending" },
    {
      $set: {
        status: "claimed",
        claimedByPlayerId: opts.claimedByPlayerId,
        claimedAt: opts.now,
      },
    },
    { returnDocument: "after" },
  );
}

export async function atomicExpireLinkToReturned(
  cores: AtomicCollection<CoreDoc>,
  opts: { groupId: string; now: Date },
): Promise<CoreDoc | null> {
  return cores.findOneAndUpdate(
    { _id: opts.groupId, state: "sent" as CoreState },
    {
      $set: {
        state: "waiting_to_pass",
        returnedAwaitingResend: true,
        returnedAt: opts.now,
        activePassLinkId: null,
        updatedAt: opts.now,
      },
    },
    { returnDocument: "after" },
  );
}

export async function atomicExpireReturnedToFree(
  cores: AtomicCollection<CoreDoc>,
  opts: { groupId: string; now: Date },
): Promise<CoreDoc | null> {
  return cores.findOneAndUpdate(
    { _id: opts.groupId, state: "waiting_to_pass" as CoreState, returnedAwaitingResend: true },
    {
      $set: {
        state: "free",
        holderId: null,
        pointsPendingSave: null,
        returnedAwaitingResend: false,
        updatedAt: opts.now,
      },
    },
    { returnDocument: "after" },
  );
}
