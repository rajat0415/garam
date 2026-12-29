import { coresCol, groupsCol, playersCol, streakDaysCol, usersCol } from "@/lib/db/collections";
import { newId, shortCode } from "@/lib/auth/ids";
import { currentWeekStart } from "@/lib/rules/leaderboard";
import { normalizeAreaKey } from "@/lib/rules/area";
import type { PlayerDoc } from "@/types/domain";

/**
 * The only way groups are formed now: players are matched into one shared
 * group per area automatically, no manual group name/invite code entry.
 * The group row is get-or-created atomically on `areaKey` (a unique index),
 * so two players discovering the same area at once can't create duplicates.
 * The core/streak-day rows are upserted the same way, keyed off the
 * resulting group id, which makes them safe to run every time regardless of
 * whether the group was just created or already existed.
 *
 * Nicknames are globally unique per account now (enforced when the account
 * sets its nickname, see engine/users.ts), so no per-group collision check
 * is needed here -- re-entering this same group (e.g. picking GARAM again
 * from the game picker) just reuses the existing player row for this userId.
 */
export async function findOrJoinGroupByArea(opts: { area: string; userId: string }): Promise<{ groupId: string; playerId: string }> {
  const now = new Date();
  const areaKey = normalizeAreaKey(opts.area);
  const candidateGroupId = newId();

  const groups = await groupsCol();
  const group = await groups.findOneAndUpdate(
    { areaKey },
    {
      $setOnInsert: {
        _id: candidateGroupId,
        name: opts.area,
        area: opts.area,
        areaKey,
        inviteCode: shortCode(10),
        createdAt: now,
        streakDay: 1,
        streakDayStartedAt: now,
        shieldAvailable: false,
        shieldEarnedAt: null,
        weekStartedAt: currentWeekStart(now),
      },
    },
    { upsert: true, returnDocument: "after" },
  );
  const groupId = group!._id;

  const cores = await coresCol();
  await cores.findOneAndUpdate(
    { _id: groupId },
    {
      $setOnInsert: {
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
      },
    },
    { upsert: true, returnDocument: "after" },
  );

  const streakDays = await streakDaysCol();
  await streakDays.findOneAndUpdate(
    { groupId, dayNumber: 1 },
    {
      $setOnInsert: {
        _id: newId(),
        groupId,
        dayNumber: 1,
        startedAt: now,
        endedAt: null,
        result: null,
        distinctHolders: [],
      },
    },
    { upsert: true, returnDocument: "after" },
  );

  const players = await playersCol();
  const existing = await players.findOne({ groupId, userId: opts.userId, leftAt: null });
  if (existing) {
    return { groupId, playerId: existing._id };
  }

  const user = await (await usersCol()).findOne({ _id: opts.userId });
  if (!user?.nickname || !user.nicknameKey) {
    throw new Error("Account has no nickname yet");
  }

  const playerId = newId();
  await players.insertOne({
    _id: playerId,
    groupId,
    userId: opts.userId,
    nickname: user.nickname,
    nicknameKey: user.nicknameKey,
    area: opts.area,
    firstHoldDone: false,
    joinedAt: now,
    leftAt: null,
  });

  return { groupId, playerId };
}

/** Joining directly off a pass link (screen 2): the group is already known. */
export async function joinGroupById(opts: { groupId: string; userId: string; area: string }): Promise<{ playerId: string }> {
  const now = new Date();
  const players = await playersCol();

  const existing = await players.findOne({ groupId: opts.groupId, userId: opts.userId, leftAt: null });
  if (existing) return { playerId: existing._id };

  const user = await (await usersCol()).findOne({ _id: opts.userId });
  if (!user?.nickname || !user.nicknameKey) {
    throw new Error("Account has no nickname yet");
  }

  const playerId = newId();
  await players.insertOne({
    _id: playerId,
    groupId: opts.groupId,
    userId: opts.userId,
    nickname: user.nickname,
    nicknameKey: user.nicknameKey,
    area: opts.area,
    firstHoldDone: false,
    joinedAt: now,
    leftAt: null,
  });
  return { playerId };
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
        nicknameKey: `(left)-${newId()}`,
        area: "(left)",
        leftAt: new Date(),
      },
    },
  );
}
