import { istDateParts } from "./quietHours";

/** Start of the current India-time week (Monday 00:00 IST) containing `now`. */
export function currentWeekStart(now: Date): Date {
  const { year, month, day } = istDateParts(now);
  const istMidnightUtcMs = Date.UTC(year, month, day, 0, 0, 0, 0) - 5.5 * 60 * 60 * 1000;
  const istMidnight = new Date(istMidnightUtcMs);
  // getUTCDay on the IST-shifted instant gives the IST weekday (0=Sun..6=Sat)
  const istWeekday = new Date(istMidnightUtcMs + 5.5 * 60 * 60 * 1000).getUTCDay();
  const daysSinceMonday = (istWeekday + 6) % 7; // Mon=0
  return new Date(istMidnight.getTime() - daysSinceMonday * 24 * 60 * 60 * 1000);
}

export function needsWeeklyReset(storedWeekStart: Date, now: Date): boolean {
  return currentWeekStart(now).getTime() !== storedWeekStart.getTime();
}
