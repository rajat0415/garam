import { GARAM_CONFIG } from "@/lib/config";

/** Returns the India-local hour (0-23) for a given instant, DST-free (IST is fixed UTC+5:30). */
export function istHour(date: Date): number {
  const istMs = date.getTime() + 5.5 * 60 * 60 * 1000;
  const istDate = new Date(istMs);
  return istDate.getUTCHours();
}

export function istDateParts(date: Date): { year: number; month: number; day: number; hour: number } {
  const istMs = date.getTime() + 5.5 * 60 * 60 * 1000;
  const d = new Date(istMs);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth(), day: d.getUTCDate(), hour: d.getUTCHours() };
}

/** True when `date` falls in the 11pm-7am IST quiet window. */
export function isQuietHours(date: Date): boolean {
  const h = istHour(date);
  const { startHour, endHour } = GARAM_CONFIG.quietHours;
  // startHour=23, endHour=7: quiet if h >= 23 or h < 7
  return h >= startHour || h < endHour;
}

/**
 * Given a start instant and a duration that should elapse while NOT counting
 * quiet hours, returns the instant the duration completes, skipping over any
 * quiet-hours windows encountered. Used for pass-link/hold timeouts (rule 8).
 */
export function addDurationSkippingQuietHours(start: Date, durationMs: number): Date {
  let cursor = start.getTime();
  let remaining = durationMs;
  const stepMs = 60 * 1000; // walk in 1-minute steps; timeouts are hour-scale so this is cheap & precise enough

  // Fast path: walk forward, accumulating only non-quiet time.
  while (remaining > 0) {
    const cursorDate = new Date(cursor);
    if (isQuietHours(cursorDate)) {
      // Jump straight to the end of quiet hours instead of stepping minute by minute.
      const parts = istDateParts(cursorDate);
      const { endHour } = GARAM_CONFIG.quietHours;
      // Compute the next IST endHour:00 after cursor, in UTC ms.
      const istMs = cursor + 5.5 * 60 * 60 * 1000;
      const istNow = new Date(istMs);
      const istEnd = new Date(
        Date.UTC(istNow.getUTCFullYear(), istNow.getUTCMonth(), istNow.getUTCDate(), endHour, 0, 0, 0),
      );
      let istEndMs = istEnd.getTime();
      if (istEndMs <= istMs) {
        istEndMs += 24 * 60 * 60 * 1000;
      }
      const utcEndMs = istEndMs - 5.5 * 60 * 60 * 1000;
      cursor = utcEndMs;
      void parts;
      continue;
    }
    const step = Math.min(stepMs, remaining);
    cursor += step;
    remaining -= step;
  }
  return new Date(cursor);
}

/** How much of [from, to] overlaps quiet hours, in ms. Used to compute "elapsed active time". */
export function activeMsBetween(from: Date, to: Date): number {
  if (to <= from) return 0;
  let cursor = from.getTime();
  const end = to.getTime();
  let active = 0;
  while (cursor < end) {
    const cursorDate = new Date(cursor);
    if (isQuietHours(cursorDate)) {
      const istMs = cursor + 5.5 * 60 * 60 * 1000;
      const istNow = new Date(istMs);
      const { endHour } = GARAM_CONFIG.quietHours;
      const istEnd = new Date(
        Date.UTC(istNow.getUTCFullYear(), istNow.getUTCMonth(), istNow.getUTCDate(), endHour, 0, 0, 0),
      );
      let istEndMs = istEnd.getTime();
      if (istEndMs <= istMs) istEndMs += 24 * 60 * 60 * 1000;
      const utcEndMs = istEndMs - 5.5 * 60 * 60 * 1000;
      cursor = Math.min(utcEndMs, end);
    } else {
      const istMs = cursor + 5.5 * 60 * 60 * 1000;
      const istNow = new Date(istMs);
      const { startHour } = GARAM_CONFIG.quietHours;
      const istStart = new Date(
        Date.UTC(istNow.getUTCFullYear(), istNow.getUTCMonth(), istNow.getUTCDate(), startHour, 0, 0, 0),
      );
      let istStartMs = istStart.getTime();
      if (istStartMs <= istMs) istStartMs += 24 * 60 * 60 * 1000;
      const utcStartMs = istStartMs - 5.5 * 60 * 60 * 1000;
      const segEnd = Math.min(utcStartMs, end);
      active += segEnd - cursor;
      cursor = segEnd;
    }
  }
  return active;
}
