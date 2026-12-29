import { describe, expect, it } from "vitest";
import { resolveLetGo, hasMeltedByNow, pointsForHold } from "@/lib/rules/points";
import { atomicLazyMelt, atomicLetGo } from "@/lib/db/atomicActions";
import { FakeCollection } from "./testUtils/fakeCollection";
import type { CoreDoc } from "@/types/domain";

function baseCore(overrides: Partial<CoreDoc> = {}): CoreDoc {
  return {
    _id: "group1",
    groupId: "group1",
    state: "held",
    holderId: "p1",
    heldAt: new Date("2026-01-05T08:00:00.000Z"),
    meltAt: new Date("2026-01-05T08:00:20.000Z"),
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

describe("rule 4+5: points and LET GO resolution", () => {
  it("points = floor(seconds^2 / 2)", () => {
    expect(pointsForHold(10)).toBe(50);
    expect(pointsForHold(9)).toBe(40);
    expect(pointsForHold(0)).toBe(0);
  });

  it("letting go before the melt deadline is safe and saves points", () => {
    const heldAt = new Date("2026-01-05T08:00:00.000Z");
    const meltAt = new Date("2026-01-05T08:00:20.000Z");
    const letGoAt = new Date("2026-01-05T08:00:15.000Z");
    const result = resolveLetGo({ heldAt, letGoAt, meltAt, isPractice: false });
    expect(result.outcome).toBe("safe");
    expect(result.heldSeconds).toBe(15);
    expect(result.points).toBe(112);
  });

  it("letting go within the 300ms grace period after the deadline is still safe", () => {
    const heldAt = new Date("2026-01-05T08:00:00.000Z");
    const meltAt = new Date("2026-01-05T08:00:20.000Z");
    const letGoAt = new Date("2026-01-05T08:00:20.250Z");
    const result = resolveLetGo({ heldAt, letGoAt, meltAt, isPractice: false });
    expect(result.outcome).toBe("safe");
  });

  it("letting go after the grace period melts, losing points", () => {
    const heldAt = new Date("2026-01-05T08:00:00.000Z");
    const meltAt = new Date("2026-01-05T08:00:20.000Z");
    const letGoAt = new Date("2026-01-05T08:00:20.400Z");
    const result = resolveLetGo({ heldAt, letGoAt, meltAt, isPractice: false });
    expect(result.outcome).toBe("melted");
    expect(result.points).toBe(0);
  });

  it("a practice hold can't melt before 15s even if the secret meltAt is earlier", () => {
    const heldAt = new Date("2026-01-05T08:00:00.000Z");
    const meltAt = new Date("2026-01-05T08:00:08.000Z"); // would normally melt at 8s
    const letGoAt = new Date("2026-01-05T08:00:12.000Z");
    const result = resolveLetGo({ heldAt, letGoAt, meltAt, isPractice: true });
    expect(result.outcome).toBe("safe");
  });

  it("a practice hold ends safely exactly at 15s regardless of player timing", () => {
    const heldAt = new Date("2026-01-05T08:00:00.000Z");
    const meltAt = new Date("2026-01-05T08:00:08.000Z");
    const letGoAt = new Date("2026-01-05T08:00:30.000Z"); // player held way past 15s
    const result = resolveLetGo({ heldAt, letGoAt, meltAt, isPractice: true });
    expect(result.outcome).toBe("safe");
    expect(result.heldSeconds).toBe(15);
  });

  it("hasMeltedByNow lazily detects an expired hold without any explicit LET GO", () => {
    const heldAt = new Date("2026-01-05T08:00:00.000Z");
    const meltAt = new Date("2026-01-05T08:00:20.000Z");
    expect(hasMeltedByNow({ heldAt, meltAt, isPractice: false, now: new Date("2026-01-05T08:00:19.000Z") })).toBe(
      false,
    );
    expect(hasMeltedByNow({ heldAt, meltAt, isPractice: false, now: new Date("2026-01-05T08:00:21.000Z") })).toBe(
      true,
    );
  });

  it("closing the page doesn't stop the clock: a lazy melt check still fires on next read", async () => {
    const cores = new FakeCollection<CoreDoc>([
      baseCore({ meltAt: new Date("2026-01-05T08:00:05.000Z") }), // already expired
    ]);
    const updated = await atomicLazyMelt(cores, { groupId: "group1", now: new Date("2026-01-05T09:00:00.000Z") });
    expect(updated?.state).toBe("melted");
    expect(updated?.holderId).toBeNull();
  });

  it("an explicit safe LET GO moves held -> waiting_to_pass and stores pending points", async () => {
    const cores = new FakeCollection<CoreDoc>([baseCore()]);
    const updated = await atomicLetGo(cores, {
      groupId: "group1",
      expectedHolderId: "p1",
      now: new Date(),
      outcome: "safe",
      points: 80,
    });
    expect(updated?.state).toBe("waiting_to_pass");
    expect(updated?.pointsPendingSave).toBe(80);
  });

  it("a LET GO from someone who isn't the current holder matches nothing", async () => {
    const cores = new FakeCollection<CoreDoc>([baseCore({ holderId: "p1" })]);
    const updated = await atomicLetGo(cores, {
      groupId: "group1",
      expectedHolderId: "p2",
      now: new Date(),
      outcome: "safe",
      points: 80,
    });
    expect(updated).toBeNull();
  });
});
