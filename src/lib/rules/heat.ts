import { GARAM_CONFIG } from "@/lib/config";

/**
 * Heat level in [0, 1]. Derived from streak day (later days run hotter) and
 * recency of the last melt (fresh cores start cooler). This is a hint shown
 * to clients, never the exact melt time (rule: "heat shown is a hint").
 */
export function computeHeatLevel(opts: { streakDay: number; lastMeltedAt: Date | null; now: Date }): number {
  const dayHeat = Math.min(1, opts.streakDay / 10);
  let recencyHeat = 1;
  if (opts.lastMeltedAt) {
    const sinceMs = opts.now.getTime() - opts.lastMeltedAt.getTime();
    const coolingWindowMs = 30 * 60 * 1000;
    recencyHeat = Math.min(1, sinceMs / coolingWindowMs);
  }
  return Math.max(0, Math.min(1, 0.5 * dayHeat + 0.5 * recencyHeat));
}

/**
 * Adds small false alarms around the true heat so the number shown is a hint,
 * not the exact answer (spec: "Add small false alarms").
 */
export function displayHeat(trueHeat: number, rand: () => number = Math.random): number {
  const jitter = (rand() - 0.5) * 0.15;
  return Math.max(0, Math.min(1, trueHeat + jitter));
}

/**
 * Secretly picks a melt duration in seconds, between min and max, skewed
 * toward the minimum when heat is high. Must never be derivable by the
 * client from anything it's told.
 */
export function pickMeltSeconds(heatLevel: number, rand: () => number = Math.random): number {
  const { minSeconds, maxSeconds, hotSkewMax } = GARAM_CONFIG.melt;
  const u = rand();
  // Skew exponent grows with heat: at heat=0 this is uniform (exponent 1),
  // at heat=1 it strongly favors low values (exponent up to ~1/(1-hotSkewMax)).
  const skew = 1 / (1 - heatLevel * hotSkewMax);
  const skewed = Math.pow(u, skew);
  const seconds = minSeconds + skewed * (maxSeconds - minSeconds);
  return Math.round(seconds * 100) / 100;
}
