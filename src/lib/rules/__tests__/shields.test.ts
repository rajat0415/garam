import { describe, expect, it } from "vitest";
import { shouldEarnShield, applyShieldToMelt } from "@/lib/rules/shield";

describe("rule 12: shield", () => {
  it("earns a shield 7 days after group creation if none ever earned", () => {
    const groupCreatedAt = new Date("2026-01-01T00:00:00.000Z");
    const justBefore = new Date("2026-01-07T23:59:59.000Z");
    const justAfter = new Date("2026-01-08T00:00:00.000Z");
    expect(
      shouldEarnShield({ shieldAvailable: false, shieldEarnedAt: null, groupCreatedAt, now: justBefore }),
    ).toBe(false);
    expect(
      shouldEarnShield({ shieldAvailable: false, shieldEarnedAt: null, groupCreatedAt, now: justAfter }),
    ).toBe(true);
  });

  it("never stocks more than 1 shield", () => {
    const groupCreatedAt = new Date("2026-01-01T00:00:00.000Z");
    const now = new Date("2026-02-01T00:00:00.000Z");
    expect(shouldEarnShield({ shieldAvailable: true, shieldEarnedAt: null, groupCreatedAt, now })).toBe(false);
  });

  it("resets the 7-day clock from the last earn, not from group creation", () => {
    const groupCreatedAt = new Date("2026-01-01T00:00:00.000Z");
    const shieldEarnedAt = new Date("2026-01-10T00:00:00.000Z");
    const sixDaysLater = new Date("2026-01-16T00:00:00.000Z");
    const eightDaysLater = new Date("2026-01-18T00:00:00.000Z");
    expect(shouldEarnShield({ shieldAvailable: false, shieldEarnedAt, groupCreatedAt, now: sixDaysLater })).toBe(
      false,
    );
    expect(shouldEarnShield({ shieldAvailable: false, shieldEarnedAt, groupCreatedAt, now: eightDaysLater })).toBe(
      true,
    );
  });

  it("absorbs exactly one melt and is then consumed", () => {
    const result = applyShieldToMelt(true);
    expect(result.absorbed).toBe(true);
    expect(result.shieldAvailable).toBe(false);
  });

  it("does nothing when no shield is in stock", () => {
    const result = applyShieldToMelt(false);
    expect(result.absorbed).toBe(false);
    expect(result.shieldAvailable).toBe(false);
  });
});
