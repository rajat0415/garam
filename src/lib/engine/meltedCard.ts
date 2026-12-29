import { holdsCol, playersCol } from "@/lib/db/collections";
import { pointsForHold } from "@/lib/rules/points";

export interface MeltedCardData {
  nickname: string;
  dayEnded: number;
  heldSeconds: number;
  pointsLost: number;
}

/** Screen 5's share card: who, which day it ended, and points lost. */
export async function buildMeltedCard(groupId: string): Promise<MeltedCardData | null> {
  const holds = await holdsCol();
  const players = await playersCol();

  const lastMelt = await holds.findOne({ groupId, outcome: "melted" }, { sort: { startedAt: -1 } });
  if (!lastMelt || !lastMelt.endedAt) return null;

  const player = await players.findOne({ _id: lastMelt.playerId });
  // Use the secret meltAt, not endedAt: a melt is often only *discovered*
  // later (the next lazy-expiry check), so endedAt is when someone noticed,
  // not when the core actually melted.
  const heldSeconds = (lastMelt.meltAt.getTime() - lastMelt.startedAt.getTime()) / 1000;

  return {
    nickname: player?.nickname ?? "Someone",
    dayEnded: lastMelt.streakDayAtStart,
    heldSeconds,
    pointsLost: pointsForHold(heldSeconds),
  };
}
