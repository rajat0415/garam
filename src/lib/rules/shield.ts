import { GARAM_CONFIG } from "@/lib/config";

/** Rule 12: a group earns one shield every 7 days, max stock 1. */
export function shouldEarnShield(opts: {
  shieldAvailable: boolean;
  shieldEarnedAt: Date | null;
  groupCreatedAt: Date;
  now: Date;
}): boolean {
  if (opts.shieldAvailable) return false; // already at max stock
  const since = opts.shieldEarnedAt ?? opts.groupCreatedAt;
  return opts.now.getTime() - since.getTime() >= GARAM_CONFIG.shield.earnEveryMs;
}

/**
 * Applies a shield to absorb one melt. Returns whether the melt was
 * absorbed and the shield consumed.
 */
export function applyShieldToMelt(shieldAvailable: boolean): { absorbed: boolean; shieldAvailable: boolean } {
  if (shieldAvailable) {
    return { absorbed: true, shieldAvailable: false };
  }
  return { absorbed: false, shieldAvailable: false };
}
