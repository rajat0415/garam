import { describe, expect, it } from "vitest";
import { canPlayerTakeCore, othersNeededToRetake, isOnMeltCooldown } from "@/lib/rules/cooldown";

describe("rule 9: cooldown before retaking the core", () => {
  it("needs 2 others in a group of 4+", () => {
    expect(othersNeededToRetake(4)).toBe(2);
    expect(othersNeededToRetake(10)).toBe(2);
  });

  it("needs only 1 other in a group smaller than 4", () => {
    expect(othersNeededToRetake(3)).toBe(1);
    expect(othersNeededToRetake(2)).toBe(1);
  });

  it("blocks a retake until enough distinct other holders have held it", () => {
    const result = canPlayerTakeCore({
      playerId: "p1",
      totalJoinedPlayers: 10,
      distinctHoldersSinceLastHold: new Set(["p2"]),
    });
    expect(result).toBe(false);
  });

  it("allows a retake once enough distinct others have held it", () => {
    const result = canPlayerTakeCore({
      playerId: "p1",
      totalJoinedPlayers: 10,
      distinctHoldersSinceLastHold: new Set(["p2", "p3"]),
    });
    expect(result).toBe(true);
  });

  it("does not count the player's own holds toward their own cooldown requirement", () => {
    const result = canPlayerTakeCore({
      playerId: "p1",
      totalJoinedPlayers: 10,
      distinctHoldersSinceLastHold: new Set(["p1", "p2", "p3"]),
    });
    // p1 is excluded, leaving only p2 and p3 -> satisfies the default 2
    expect(result).toBe(true);
  });

  it("small group (< 4 joined) relaxes to 1 other distinct holder", () => {
    const result = canPlayerTakeCore({
      playerId: "p1",
      totalJoinedPlayers: 3,
      distinctHoldersSinceLastHold: new Set(["p2"]),
    });
    expect(result).toBe(true);
  });

  it("melt cooldown (24h) blocks holding regardless of who else has held", () => {
    const now = new Date("2026-01-05T12:00:00.000Z");
    const cooldownUntil = new Date("2026-01-06T06:00:00.000Z");
    expect(isOnMeltCooldown(cooldownUntil, now)).toBe(true);
    expect(isOnMeltCooldown(cooldownUntil, new Date("2026-01-06T07:00:00.000Z"))).toBe(false);
    expect(isOnMeltCooldown(null, now)).toBe(false);
  });
});
