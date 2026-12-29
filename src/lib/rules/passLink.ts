import { GARAM_CONFIG } from "@/lib/config";
import { addDurationSkippingQuietHours } from "./quietHours";

export function computeLinkExpiry(createdAt: Date, isResend: boolean): Date {
  const durationMs = isResend ? GARAM_CONFIG.passLink.resendWindowMs : GARAM_CONFIG.passLink.firstWindowMs;
  return addDurationSkippingQuietHours(createdAt, durationMs);
}

export function isLinkExpired(expiresAt: Date, now: Date): boolean {
  return now.getTime() >= expiresAt.getTime();
}

export function computeHolderPassTimeout(heldAt: Date): Date {
  return addDurationSkippingQuietHours(heldAt, GARAM_CONFIG.holdPassTimeoutMs);
}

export function computeMeltCooldownEnd(meltedAt: Date): Date {
  return new Date(meltedAt.getTime() + GARAM_CONFIG.meltConsequences.holderCooldownMs);
}

export function computeNewCoreAvailableAt(meltedAt: Date): Date {
  return new Date(meltedAt.getTime() + GARAM_CONFIG.meltConsequences.newCoreDelayMs);
}
