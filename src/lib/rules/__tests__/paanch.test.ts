import { describe, expect, it } from "vitest";
import {
  isWordGuessed,
  markGuess,
  paanchDailyIndexFor,
  paanchDailyPoints,
  paanchDateKey,
  pickSecretWord,
} from "@/lib/rules/paanch";

describe("markGuess", () => {
  it("APPLE / PAPER: P wrong place, A wrong place, P right place, E wrong place, R no", () => {
    expect(markGuess("apple", "paper")).toEqual(["present", "present", "correct", "present", "absent"]);
  });

  it("ROBOT / FLOOR: F no, L no, O wrong place, O right place, R wrong place", () => {
    expect(markGuess("robot", "floor")).toEqual(["absent", "absent", "present", "correct", "present"]);
  });

  it("TIGER / EERIE: E wrong place, E no, R wrong place, I wrong place, E no", () => {
    expect(markGuess("tiger", "eerie")).toEqual(["present", "absent", "present", "present", "absent"]);
  });

  it("marks an exact match fully correct", () => {
    expect(markGuess("apple", "apple")).toEqual(["correct", "correct", "correct", "correct", "correct"]);
  });

  it("is case-insensitive", () => {
    expect(markGuess("APPLE", "PAPER")).toEqual(markGuess("apple", "paper"));
  });
});

describe("isWordGuessed", () => {
  it("true only when every mark is correct", () => {
    expect(isWordGuessed(["correct", "correct", "correct", "correct", "correct"])).toBe(true);
    expect(isWordGuessed(["correct", "correct", "present", "correct", "correct"])).toBe(false);
  });
});

describe("pickSecretWord", () => {
  const candidates = ["apple", "paper", "robot", "floor", "tiger"];

  it("prefers a word neither account has ever played", () => {
    const history = new Map([
      ["u1", new Map([["apple", 100]])],
      ["u2", new Map([["paper", 50]])],
    ]);
    const picked = pickSecretWord(candidates, history, ["u1", "u2"], () => 0);
    expect(["robot", "floor", "tiger"]).toContain(picked);
  });

  it("degrades correctly to a single account (practice mode)", () => {
    const history = new Map([["u1", new Map([["apple", 100]])]]);
    const picked = pickSecretWord(candidates, history, ["u1"], () => 0);
    expect(picked).not.toBe("apple");
  });

  it("when every word has been played by someone, picks the one played longest ago", () => {
    const history = new Map([
      ["u1", new Map([["apple", 500], ["paper", 100], ["robot", 300], ["floor", 400], ["tiger", 200]])],
      ["u2", new Map()],
    ]);
    // "paper" has the lowest max(lastPlayedAt) across both accounts (100), so it's the longest-ago-played.
    const picked = pickSecretWord(candidates, history, ["u1", "u2"]);
    expect(picked).toBe("paper");
  });

  it("uses the max of both accounts' timestamps, not the min", () => {
    const history = new Map([
      ["u1", new Map([["apple", 10], ["paper", 10], ["robot", 10], ["floor", 10], ["tiger", 10]])],
      ["u2", new Map([["apple", 10], ["paper", 10], ["robot", 10], ["floor", 999], ["tiger", 10]])],
    ]);
    // every word tied at 10 except floor (999 for u2) -- floor should lose out to any of the tied-10 words.
    const picked = pickSecretWord(candidates, history, ["u1", "u2"]);
    expect(picked).not.toBe("floor");
  });
});

describe("paanchDailyPoints", () => {
  const table = [20, 17, 14, 11, 8, 5];

  it("matches the spec's table for each try count", () => {
    expect(paanchDailyPoints(1, table)).toBe(20);
    expect(paanchDailyPoints(2, table)).toBe(17);
    expect(paanchDailyPoints(3, table)).toBe(14);
    expect(paanchDailyPoints(4, table)).toBe(11);
    expect(paanchDailyPoints(5, table)).toBe(8);
    expect(paanchDailyPoints(6, table)).toBe(5);
  });

  it("is 0 for a failed attempt", () => {
    expect(paanchDailyPoints(null, table)).toBe(0);
  });

  it("rejects an out-of-range try count", () => {
    expect(() => paanchDailyPoints(7, table)).toThrow();
    expect(() => paanchDailyPoints(0, table)).toThrow();
  });
});

describe("paanchDailyIndexFor / paanchDateKey", () => {
  it("is stable within the same IST calendar day and advances the next day", () => {
    const poolSize = 450;
    const morning = new Date("2026-01-15T03:00:00Z"); // ~8:30am IST
    const night = new Date("2026-01-15T17:00:00Z"); // ~10:30pm IST, same IST day
    const nextDay = new Date("2026-01-16T03:00:00Z");

    expect(paanchDailyIndexFor(morning, poolSize)).toBe(paanchDailyIndexFor(night, poolSize));
    expect(paanchDailyIndexFor(morning, poolSize)).not.toBe(paanchDailyIndexFor(nextDay, poolSize));
  });

  it("stays within [0, poolSize)", () => {
    const poolSize = 450;
    for (const iso of ["2026-01-01T00:00:00Z", "2030-06-15T12:00:00Z", "1999-12-31T23:59:00Z"]) {
      const idx = paanchDailyIndexFor(new Date(iso), poolSize);
      expect(idx).toBeGreaterThanOrEqual(0);
      expect(idx).toBeLessThan(poolSize);
    }
  });

  it("date key matches YYYY-MM-DD in IST", () => {
    // 2026-01-15T19:00:00Z is 2026-01-16T00:30 IST -- already the next IST day.
    expect(paanchDateKey(new Date("2026-01-15T19:00:00Z"))).toBe("2026-01-16");
  });
});
