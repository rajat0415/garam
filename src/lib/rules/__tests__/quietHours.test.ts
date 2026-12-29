import { describe, expect, it } from "vitest";
import { isQuietHours, addDurationSkippingQuietHours, activeMsBetween } from "@/lib/rules/quietHours";

// IST = UTC+5:30. 11pm IST = 17:30 UTC same day. 7am IST = 1:30 UTC same day.
describe("quiet hours (11pm-7am IST)", () => {
  it("flags 11pm IST and later as quiet", () => {
    const date = new Date("2026-01-05T17:30:00.000Z"); // 23:00 IST
    expect(isQuietHours(date)).toBe(true);
  });

  it("flags just before 7am IST as quiet", () => {
    const date = new Date("2026-01-06T01:29:00.000Z"); // 06:59 IST
    expect(isQuietHours(date)).toBe(true);
  });

  it("flags 7am IST exactly as not quiet", () => {
    const date = new Date("2026-01-06T01:30:00.000Z"); // 07:00 IST
    expect(isQuietHours(date)).toBe(false);
  });

  it("flags midday IST as not quiet", () => {
    const date = new Date("2026-01-05T08:00:00.000Z"); // 13:30 IST
    expect(isQuietHours(date)).toBe(false);
  });

  it("pauses a timer that starts right before quiet hours, so it doesn't expire overnight", () => {
    // Start 10:50pm IST, 2h timeout. Naive deadline would be 12:50am IST
    // (inside quiet hours) -- but the 7h+ quiet gap must be skipped.
    const start = new Date("2026-01-05T17:20:00.000Z"); // 22:50 IST
    const result = addDurationSkippingQuietHours(start, 2 * 60 * 60 * 1000);
    // Expect: 10 min of active time elapses before quiet hours (to 11pm IST),
    // then quiet hours pause the clock until 7am IST, then 1h50m more elapses.
    const resultIstHour = new Date(result.getTime() + 5.5 * 60 * 60 * 1000).getUTCHours();
    const resultIstMinute = new Date(result.getTime() + 5.5 * 60 * 60 * 1000).getUTCMinutes();
    expect(resultIstHour).toBe(8);
    expect(resultIstMinute).toBe(50);
  });

  it("does not pause a timer entirely within daytime hours", () => {
    const start = new Date("2026-01-05T08:00:00.000Z"); // 13:30 IST
    const result = addDurationSkippingQuietHours(start, 60 * 60 * 1000);
    expect(result.getTime() - start.getTime()).toBe(60 * 60 * 1000);
  });

  it("activeMsBetween excludes quiet-hour spans", () => {
    const from = new Date("2026-01-05T17:20:00.000Z"); // 22:50 IST
    const to = new Date("2026-01-06T02:30:00.000Z"); // 08:00 IST next day
    const active = activeMsBetween(from, to);
    // Active: 10 min before quiet + 1h after quiet ends = 70 min
    expect(active).toBe(70 * 60 * 1000);
  });
});
