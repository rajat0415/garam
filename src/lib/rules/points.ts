import { GARAM_CONFIG } from "@/lib/config";

export function pointsForHold(heldSeconds: number): number {
  return GARAM_CONFIG.points.formula(Math.max(0, heldSeconds));
}

/** Resolves a LET GO: did the player beat the melt deadline (with grace)? */
export function resolveLetGo(opts: {
  heldAt: Date;
  letGoAt: Date;
  meltAt: Date;
  isPractice: boolean;
}): { outcome: "safe" | "melted"; heldSeconds: number; points: number } {
  const { heldAt, letGoAt, meltAt, isPractice } = opts;
  const graceMs = GARAM_CONFIG.melt.graceMs;
  const practiceMinMs = GARAM_CONFIG.practiceHold.minSafeSeconds * 1000;

  let heldMs = letGoAt.getTime() - heldAt.getTime();
  let effectiveMeltAt = meltAt;

  if (isPractice) {
    // Rule 13: practice hold can't melt before 15s, and ends safely at 15s.
    const practiceFloor = new Date(heldAt.getTime() + practiceMinMs);
    if (effectiveMeltAt.getTime() < practiceFloor.getTime()) {
      effectiveMeltAt = practiceFloor;
    }
    if (heldMs >= practiceMinMs) {
      heldMs = practiceMinMs;
      const heldSeconds = heldMs / 1000;
      return { outcome: "safe", heldSeconds, points: pointsForHold(heldSeconds) };
    }
  }

  const inTime = letGoAt.getTime() <= effectiveMeltAt.getTime() + graceMs;
  const heldSeconds = heldMs / 1000;
  if (inTime) {
    return { outcome: "safe", heldSeconds, points: pointsForHold(heldSeconds) };
  }
  return { outcome: "melted", heldSeconds, points: 0 };
}

/** Server-side melt check independent of a LET GO action (polling / lazy expiry). */
export function hasMeltedByNow(opts: { meltAt: Date; now: Date; isPractice: boolean; heldAt: Date }): boolean {
  if (opts.isPractice) {
    const practiceFloor = opts.heldAt.getTime() + GARAM_CONFIG.practiceHold.minSafeSeconds * 1000;
    const effectiveMeltAt = Math.max(opts.meltAt.getTime(), practiceFloor);
    return opts.now.getTime() > effectiveMeltAt + GARAM_CONFIG.melt.graceMs;
  }
  return opts.now.getTime() > opts.meltAt.getTime() + GARAM_CONFIG.melt.graceMs;
}
