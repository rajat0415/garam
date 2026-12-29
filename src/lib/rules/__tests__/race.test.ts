import { describe, expect, it } from "vitest";
import { FakeCollection } from "./testUtils/fakeCollection";
import { atomicClaimPassLink, atomicTakeFreeCore, atomicTakeViaLink } from "@/lib/db/atomicActions";
import type { CoreDoc, PassLinkDoc } from "@/types/domain";

function baseCore(overrides: Partial<CoreDoc> = {}): CoreDoc {
  return {
    _id: "group1",
    groupId: "group1",
    state: "free",
    holderId: null,
    heldAt: null,
    meltAt: null,
    isPracticeHold: false,
    pointsPendingSave: null,
    lastMeltedAt: null,
    activePassLinkId: null,
    returnedAwaitingResend: false,
    returnedAt: null,
    waitingToPassSince: null,
    updatedAt: new Date(),
    ...overrides,
  };
}

describe("race: taking a free core", () => {
  it("only lets exactly one of N concurrent TAKE calls win", async () => {
    const cores = new FakeCollection<CoreDoc>([baseCore()]);
    const now = new Date();
    const meltAt = new Date(now.getTime() + 20_000);

    const attempts = await Promise.all(
      ["p1", "p2", "p3", "p4", "p5"].map((playerId) =>
        atomicTakeFreeCore(cores, { groupId: "group1", playerId, meltAt, now, isPractice: false }),
      ),
    );

    const winners = attempts.filter((result) => result !== null);
    expect(winners).toHaveLength(1);
    expect(cores.get("group1")?.state).toBe("held");
    expect(cores.get("group1")?.holderId).toBe(winners[0]?.holderId);
  });

  it("a second TAKE after the core is already held finds nothing to update", async () => {
    const cores = new FakeCollection<CoreDoc>([baseCore({ state: "held", holderId: "p1" })]);
    const result = await atomicTakeFreeCore(cores, {
      groupId: "group1",
      playerId: "p2",
      meltAt: new Date(),
      now: new Date(),
      isPractice: false,
    });
    expect(result).toBeNull();
  });
});

describe("race: taking the core off a claimed pass link", () => {
  it("only one of N concurrent TAKE-VIA-LINK calls on the same link wins", async () => {
    const cores = new FakeCollection<CoreDoc>([
      baseCore({ state: "sent", holderId: null, activePassLinkId: "link1" }),
    ]);
    const now = new Date();
    const meltAt = new Date(now.getTime() + 20_000);

    const attempts = await Promise.all(
      ["p2", "p3", "p4"].map((playerId) =>
        atomicTakeViaLink(cores, { groupId: "group1", passLinkId: "link1", playerId, meltAt, now, isPractice: false }),
      ),
    );

    const winners = attempts.filter((r) => r !== null);
    expect(winners).toHaveLength(1);
    expect(cores.get("group1")?.state).toBe("held");
  });

  it("refuses to take via a link that no longer matches the core's active link", async () => {
    const cores = new FakeCollection<CoreDoc>([baseCore({ state: "sent", activePassLinkId: "other-link" })]);
    const result = await atomicTakeViaLink(cores, {
      groupId: "group1",
      passLinkId: "link1",
      playerId: "p2",
      meltAt: new Date(),
      now: new Date(),
      isPractice: false,
    });
    expect(result).toBeNull();
  });
});

describe("race: single-use pass link claim", () => {
  function baseLink(overrides: Partial<PassLinkDoc> = {}): PassLinkDoc {
    return {
      _id: "link1",
      groupId: "group1",
      token: "tok-abc",
      fromPlayerId: "p1",
      status: "pending",
      createdAt: new Date(),
      expiresAt: new Date(Date.now() + 1000 * 60 * 60),
      claimedByPlayerId: null,
      claimedAt: null,
      isResend: false,
      ...overrides,
    };
  }

  it("only one of N concurrent claims on the same token wins", async () => {
    const links = new FakeCollection<PassLinkDoc>([baseLink()]);
    const now = new Date();

    const attempts = await Promise.all(
      ["p2", "p3", "p4"].map((claimedByPlayerId) =>
        atomicClaimPassLink(links, { token: "tok-abc", claimedByPlayerId, now }),
      ),
    );

    const winners = attempts.filter((r) => r !== null);
    expect(winners).toHaveLength(1);
    expect(links.get("link1")?.status).toBe("claimed");
  });
});
