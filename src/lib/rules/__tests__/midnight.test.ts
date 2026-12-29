import { describe, expect, it } from "vitest";
import {
  istDayKey,
  istMidnightBoundaryCrossed,
  requiredDistinctPlayers,
  evaluateStreakDay,
  nextDayNumber,
  msUntilNextMidnightIST,
} from "@/lib/rules/streak";

describe("rule 10: streak day rollover at midnight IST", () => {
  it("23:59 IST and 00:01 IST are different day keys", () => {
    const beforeMidnight = new Date("2026-01-05T18:29:00.000Z"); // 23:59 IST Jan 5
    const afterMidnight = new Date("2026-01-05T18:31:00.000Z"); // 00:01 IST Jan 6
    expect(istDayKey(beforeMidnight)).not.toBe(istDayKey(afterMidnight));
  });

  it("detects the boundary was crossed", () => {
    const lastKey = istDayKey(new Date("2026-01-05T10:00:00.000Z"));
    const later = new Date("2026-01-06T10:00:00.000Z");
    expect(istMidnightBoundaryCrossed(lastKey, later)).toBe(true);
  });

  it("does not falsely trigger within the same IST day", () => {
    const lastKey = istDayKey(new Date("2026-01-05T03:00:00.000Z"));
    const laterSameDay = new Date("2026-01-05T18:00:00.000Z");
    expect(istMidnightBoundaryCrossed(lastKey, laterSameDay)).toBe(false);
  });

  it("day 1-3 require 3 distinct players, day 4-7 require 5, day 8+ require 8", () => {
    expect(requiredDistinctPlayers({ day: 1, activePlayersLast3Days: 100 })).toBe(3);
    expect(requiredDistinctPlayers({ day: 3, activePlayersLast3Days: 100 })).toBe(3);
    expect(requiredDistinctPlayers({ day: 4, activePlayersLast3Days: 100 })).toBe(5);
    expect(requiredDistinctPlayers({ day: 7, activePlayersLast3Days: 100 })).toBe(5);
    expect(requiredDistinctPlayers({ day: 8, activePlayersLast3Days: 100 })).toBe(8);
    expect(requiredDistinctPlayers({ day: 50, activePlayersLast3Days: 100 })).toBe(8);
  });

  it("never requires more than 60% of recently-active players", () => {
    // Day 8 normally needs 8, but with only 10 active players, 60% = 6
    expect(requiredDistinctPlayers({ day: 8, activePlayersLast3Days: 10 })).toBe(6);
  });

  it("never drops below the floor of 2, even with a tiny active pool", () => {
    expect(requiredDistinctPlayers({ day: 8, activePlayersLast3Days: 2 })).toBe(2);
  });

  it("day advances on met, resets to 1 on missed", () => {
    expect(evaluateStreakDay({ day: 1, distinctHolders: 3, activePlayersLast3Days: 20 })).toBe("met");
    expect(evaluateStreakDay({ day: 1, distinctHolders: 2, activePlayersLast3Days: 20 })).toBe("missed");
    expect(nextDayNumber(5, "met")).toBe(6);
    expect(nextDayNumber(5, "missed")).toBe(1);
  });

  it("counts down to the next midnight IST", () => {
    const justBeforeMidnight = new Date("2026-01-05T18:29:00.000Z"); // 23:59 IST
    expect(msUntilNextMidnightIST(justBeforeMidnight)).toBe(60 * 1000);

    const noonIST = new Date("2026-01-05T06:30:00.000Z"); // 12:00 IST
    expect(msUntilNextMidnightIST(noonIST)).toBe(12 * 60 * 60 * 1000);

    const justAfterMidnight = new Date("2026-01-05T18:31:00.000Z"); // 00:01 IST Jan 6
    expect(msUntilNextMidnightIST(justAfterMidnight)).toBe(23 * 60 * 60 * 1000 + 59 * 60 * 1000);
  });
});
