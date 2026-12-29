import { coresCol, groupsCol, playersCol, streakDaysCol } from "@/lib/db/collections";
import { newId, shortCode, sha256Hex } from "@/lib/auth/ids";
import { currentWeekStart } from "@/lib/rules/leaderboard";
import type { PlayerDoc } from "@/types/domain";

export type CreateGroupResult = { groupId: string; inviteCode: string; playerId: string; recoverySecret: string };

export async function createGroup(opts: { name: string; area: string; nickname: string; playerArea: string }): Promise<CreateGroupResult> {
  const now = new Date();
  const groupId = newId();
  const inviteCode = shortCode(10);
  const playerId = newId();
  const recoverySecret = shortCode(24);

  const groups = await groupsCol();
  await groups.insertOne({
    _id: groupId,
    name: opts.name,
    area: opts.area,
    inviteCode,
    createdAt: now,
    streakDay: 1,
    streakDayStartedAt: now,
    shieldAvailable: false,
    shieldEarnedAt: null,
    weekStartedAt: currentWeekStart(now),
  });

  const cores = await coresCol();
  await cores.insertOne({
    _id: groupId,
    groupId,
    state: "free",
    holderId: null,
    heldAt: null,
    meltAt: null,
    isPracticeHold: false,
    pointsPendingSave: null,
    lastMeltedAt: null,
    activePassLinkId: null,
    returnedAwaitingResend: false,
    returnedAt: null,
    waitingToPassSince: null,
    updatedAt: now,
  });

  const players = await playersCol();
  await players.insertOne({
    _id: playerId,
    groupId,
    nickname: opts.nickname,
    area: opts.playerArea,
    recoverySecretHash: sha256Hex(recoverySecret),
    firstHoldDone: false,
    cooldownUntil: null,
    joinedAt: now,
    leftAt: null,
  });

  const streakDays = await streakDaysCol();
  await streakDays.insertOne({
    _id: newId(),
    groupId,
    dayNumber: 1,
    startedAt: now,
    endedAt: null,
    result: null,
    distinctHolders: [],
  });

  return { groupId, inviteCode, playerId, recoverySecret };
}

export type JoinGroupResult =
  | { ok: true; groupId: string; playerId: string; recoverySecret: string }
  | { ok: false; reason: "not_found" };

export async function joinGroup(opts: { inviteCode: string; nickname: string; area: string }): Promise<JoinGroupResult> {
  const groups = await groupsCol();
  const group = await groups.findOne({ inviteCode: opts.inviteCode });
  if (!group) return { ok: false, reason: "not_found" };

  const now = new Date();
  const playerId = newId();
  const recoverySecret = shortCode(24);
  const players = await playersCol();
  await players.insertOne({
    _id: playerId,
    groupId: group._id,
    nickname: opts.nickname,
    area: opts.area,
    recoverySecretHash: sha256Hex(recoverySecret),
    firstHoldDone: false,
    cooldownUntil: null,
    joinedAt: now,
    leftAt: null,
  });

  return { ok: true, groupId: group._id, playerId, recoverySecret };
}

/** Joining directly off a pass link (screen 2): the group is already known. */
export async function joinGroupById(opts: { groupId: string; nickname: string; area: string }): Promise<{ playerId: string; recoverySecret: string }> {
  const now = new Date();
  const playerId = newId();
  const recoverySecret = shortCode(24);
  const players = await playersCol();
  await players.insertOne({
    _id: playerId,
    groupId: opts.groupId,
    nickname: opts.nickname,
    area: opts.area,
    recoverySecretHash: sha256Hex(recoverySecret),
    firstHoldDone: false,
    cooldownUntil: null,
    joinedAt: now,
    leftAt: null,
  });
  return { playerId, recoverySecret };
}

/** Rule: a player can leave the group and delete their data. */
export async function leaveGroupAndDeleteData(player: PlayerDoc): Promise<void> {
  const players = await playersCol();
  // Keep the row (holds reference playerId for the trail/leaderboard history)
  // but delete every personal field, per the "delete their data" rule.
  await players.updateOne(
    { _id: player._id },
    {
      $set: {
        nickname: "(left)",
        area: "(left)",
        leftAt: new Date(),
        recoverySecretHash: sha256Hex(newId()),
      },
    },
  );
}
