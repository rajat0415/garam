import { passLinksCol, playersCol } from "@/lib/db/collections";
import { resolveLazyExpiry } from "./expiry";
import { computeHeatLevel, displayHeat } from "@/lib/rules/heat";
import type { PassLinkStatus } from "@/types/domain";

export interface PassPreview {
  groupId: string;
  groupName: string;
  streakDay: number;
  fromNickname: string;
  status: PassLinkStatus;
  heatHint: number;
}

/** Read-only preview info, safe for a link-preview fetch (never claims the link). */
export async function buildPassPreview(token: string): Promise<PassPreview | null> {
  const passLinks = await passLinksCol();
  const link = await passLinks.findOne({ token });
  if (!link) return null;

  const { group, core } = await resolveLazyExpiry(link.groupId);
  const refreshed = await passLinks.findOne({ token });

  const players = await playersCol();
  const sender = await players.findOne({ _id: link.fromPlayerId });

  const heat = computeHeatLevel({ streakDay: group.streakDay, lastMeltedAt: core.lastMeltedAt, now: new Date() });

  return {
    groupId: link.groupId,
    groupName: group.name,
    streakDay: group.streakDay,
    fromNickname: sender?.nickname ?? "Someone",
    status: refreshed?.status ?? link.status,
    heatHint: displayHeat(heat),
  };
}
