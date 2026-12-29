import { describe, expect, it } from "vitest";
import { computeLinkExpiry, isLinkExpired, computeHolderPassTimeout } from "@/lib/rules/passLink";
import { atomicExpireLinkToReturned, atomicExpireReturnedToFree, atomicFreeAfterHolderTimeout } from "@/lib/db/atomicActions";
import { FakeCollection } from "./testUtils/fakeCollection";
import type { CoreDoc } from "@/types/domain";

function baseCore(overrides: Partial<CoreDoc> = {}): CoreDoc {
  return {
    _id: "group1",
    groupId: "group1",
    state: "sent",
    holderId: "p1",
    heldAt: null,
    meltAt: null,
    isPracticeHold: false,
    pointsPendingSave: 50,
    lastMeltedAt: null,
    activePassLinkId: "link1",
    returnedAwaitingResend: false,
    returnedAt: null,
    waitingToPassSince: null,
    updatedAt: new Date(),
    ...overrides,
  };
}

describe("rule 7: pass link lifecycle", () => {
  it("a fresh link expires 2h after creation (outside quiet hours)", () => {
    const createdAt = new Date("2026-01-05T08:00:00.000Z"); // daytime IST
    const expiry = computeLinkExpiry(createdAt, false);
    expect(expiry.getTime() - createdAt.getTime()).toBe(2 * 60 * 60 * 1000);
  });

  it("a resend link expires 1h after creation (outside quiet hours)", () => {
    const createdAt = new Date("2026-01-05T08:00:00.000Z");
    const expiry = computeLinkExpiry(createdAt, true);
    expect(expiry.getTime() - createdAt.getTime()).toBe(1 * 60 * 60 * 1000);
  });

  it("isLinkExpired is true once `now` passes expiresAt", () => {
    const expiresAt = new Date("2026-01-05T10:00:00.000Z");
    expect(isLinkExpired(expiresAt, new Date("2026-01-05T09:59:59.000Z"))).toBe(false);
    expect(isLinkExpired(expiresAt, new Date("2026-01-05T10:00:00.000Z"))).toBe(true);
  });

  it("unclaimed link returns core to sender, hotter, when expiry is detected lazily", async () => {
    const cores = new FakeCollection<CoreDoc>([baseCore()]);
    const now = new Date();
    const updated = await atomicExpireLinkToReturned(cores, { groupId: "group1", now });
    expect(updated?.state).toBe("waiting_to_pass");
    expect(updated?.returnedAwaitingResend).toBe(true);
    expect(updated?.activePassLinkId).toBeNull();
  });

  it("after the 1h resend window also lapses, the core becomes free for anyone", async () => {
    const cores = new FakeCollection<CoreDoc>([
      baseCore({ state: "waiting_to_pass", returnedAwaitingResend: true, holderId: "p1" }),
    ]);
    const updated = await atomicExpireReturnedToFree(cores, { groupId: "group1", now: new Date() });
    expect(updated?.state).toBe("free");
    expect(updated?.holderId).toBeNull();
  });

  it("a holder who never passes for 2h (outside quiet hours) times out", () => {
    const heldAt = new Date("2026-01-05T08:00:00.000Z");
    const timeout = computeHolderPassTimeout(heldAt);
    expect(timeout.getTime() - heldAt.getTime()).toBe(2 * 60 * 60 * 1000);
  });

  it("a fresh waiting_to_pass that never gets sent becomes free after its 2h timeout", async () => {
    const cores = new FakeCollection<CoreDoc>([
      baseCore({
        state: "waiting_to_pass",
        returnedAwaitingResend: false,
        holderId: "p1",
        waitingToPassSince: new Date("2026-01-05T08:00:00.000Z"),
      }),
    ]);
    const updated = await atomicFreeAfterHolderTimeout(cores, { groupId: "group1", now: new Date() });
    expect(updated?.state).toBe("free");
    expect(updated?.holderId).toBeNull();
  });

  it("does not free a returned (awaiting-resend) waiting_to_pass via the generic 2h timeout", async () => {
    const cores = new FakeCollection<CoreDoc>([
      baseCore({ state: "waiting_to_pass", returnedAwaitingResend: true, holderId: "p1" }),
    ]);
    const updated = await atomicFreeAfterHolderTimeout(cores, { groupId: "group1", now: new Date() });
    expect(updated).toBeNull();
  });
});
