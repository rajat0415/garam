import { GARAM_CONFIG } from "@/lib/config";

/**
 * Rule 9: a player can't take the core again until N other distinct people
 * have held it since their last hold. N is 2 normally, or 1 if the group has
 * fewer than 4 joined players.
 */
export function othersNeededToRetake(totalJoinedPlayers: number): number {
  const { othersNeededDefault, othersNeededSmallGroup, smallGroupThreshold } = GARAM_CONFIG.cooldown;
  return totalJoinedPlayers < smallGroupThreshold ? othersNeededSmallGroup : othersNeededDefault;
}

/**
 * distinctHoldersSinceLastHold: distinct player ids (excluding the player
 * themself) who have held the core since this player's last hold ended.
 */
export function canPlayerTakeCore(opts: {
  playerId: string;
  totalJoinedPlayers: number;
  distinctHoldersSinceLastHold: Set<string>;
}): boolean {
  const needed = othersNeededToRetake(opts.totalJoinedPlayers);
  const others = new Set(opts.distinctHoldersSinceLastHold);
  others.delete(opts.playerId);
  return others.size >= needed;
}

export function isOnMeltCooldown(cooldownUntil: Date | null, now: Date): boolean {
  if (!cooldownUntil) return false;
  return now.getTime() < cooldownUntil.getTime();
}
