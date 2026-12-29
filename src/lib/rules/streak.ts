import { GARAM_CONFIG } from "@/lib/config";
import { istDateParts } from "./quietHours";

/** The IST calendar-day key (YYYY-MM-DD) for an instant, for midnight-rollover comparisons. */
export function istDayKey(date: Date): string {
  const { year, month, day } = istDateParts(date);
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function istMidnightBoundaryCrossed(lastDayKey: string, now: Date): boolean {
  return istDayKey(now) !== lastDayKey;
}

/** Milliseconds from `now` until the next midnight Asia/Kolkata. For the home screen's countdown. */
export function msUntilNextMidnightIST(now: Date): number {
  const { year, month, day } = istDateParts(now);
  const istMidnightTodayUtcMs = Date.UTC(year, month, day, 0, 0, 0, 0) - 5.5 * 60 * 60 * 1000;
  const istMidnightTomorrowUtcMs = istMidnightTodayUtcMs + 24 * 60 * 60 * 1000;
  return istMidnightTomorrowUtcMs - now.getTime();
}

/**
 * Required distinct players for a streak day, capped at 60% of recently
 * active players (min 2 recently-active-players considered), floor 2 overall.
 */
export function requiredDistinctPlayers(opts: { day: number; activePlayersLast3Days: number }): number {
  const base = GARAM_CONFIG.streak.distinctPlayersRequired(opts.day);
  const cap = Math.max(
    GARAM_CONFIG.streak.minRequiredFloor,
    Math.floor(opts.activePlayersLast3Days * GARAM_CONFIG.streak.maxFractionOfActivePlayers),
  );
  return Math.max(GARAM_CONFIG.streak.minRequiredFloor, Math.min(base, cap));
}

export function evaluateStreakDay(opts: {
  day: number;
  distinctHolders: number;
  activePlayersLast3Days: number;
}): "met" | "missed" {
  const required = requiredDistinctPlayers({ day: opts.day, activePlayersLast3Days: opts.activePlayersLast3Days });
  return opts.distinctHolders >= required ? "met" : "missed";
}

export function nextDayNumber(current: number, result: "met" | "missed"): number {
  return result === "met" ? current + 1 : 1;
}
