import { describe, expect, it } from "vitest";
import { buildGroupUpdateText } from "@/lib/groupUpdateText";
import type { GroupView } from "@/lib/engine/view";

function baseView(overrides: Partial<GroupView> = {}): GroupView {
  return {
    groupId: "g1",
    name: "Test Crew",
    area: "Mumbai",
    inviteCode: "abc123",
    streakDay: 12,
    shieldAvailable: false,
    morePeopleNeeded: 3,
    distinctPlayersToday: 2,
    requiredPlayersToday: 5,
    msToMidnight: 1000,
    recentPasses: [],
    core: {
      state: "held",
      holderId: "p1",
      holderNickname: "Rajat",
      isYou: false,
      heldAt: null,
      heatHint: 0.5,
      pendingPoints: null,
      isPractice: false,
      returnedAwaitingResend: false,
    },
    ...overrides,
  };
}

describe("Copy group update text", () => {
  it("matches the spec example", () => {
    const text = buildGroupUpdateText(baseView());
    expect(text).toBe("GARAM Day 12. 3 more people before midnight. Rajat has the core.");
  });

  it("says the target is met when no more people are needed", () => {
    const text = buildGroupUpdateText(baseView({ morePeopleNeeded: 0 }));
    expect(text).toContain("Today's target is met.");
  });

  it("mentions a free core", () => {
    const text = buildGroupUpdateText(
      baseView({ core: { ...baseView().core, state: "free", holderId: null, holderNickname: null } }),
    );
    expect(text).toContain("The core is free");
  });

  it("uses singular 'person' for exactly one more needed", () => {
    const text = buildGroupUpdateText(baseView({ morePeopleNeeded: 1 }));
    expect(text).toContain("1 more person before midnight.");
  });
});
