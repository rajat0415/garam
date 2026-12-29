import { coresCol, groupsCol, playersCol, streakDaysCol } from "@/lib/db/collections";
import { newId, shortCode, sha256Hex } from "@/lib/auth/ids";
import { currentWeekStart } from "@/lib/rules/leaderboard";
import { normalizeAreaKey } from "@/lib/rules/area";
import { normalizeNicknameKey } from "@/lib/rules/nickname";
import type { PlayerDoc } from "@/types/domain";

export type JoinByAreaResult =
  | { ok: true; groupId: string; playerId: string; recoverySecret: string }
  | { ok: false; reason: "nickname_taken" };

/**
 * The only way groups are formed now: players are matched into one shared
 * group per area automatically, no manual group name/invite code entry.
 * The group row is get-or-created atomically on `areaKey` (a unique index),
 * so two players discovering the same area at once can't create duplicates.
 * The core/streak-day rows are upserted the same way, keyed off the
 * resulting group id, which makes them safe to run every time regardless of
 * whether the group was just created or already existed.
 *
 * `existingPlayerId` (the caller's current `garam_player` cookie, if any) is
 * checked first so re-entering this same group -- e.g. picking GARAM again
 * from the game picker after trying Connect 4 -- reuses that player instead
 * of inserting a duplicate one. Nickname uniqueness (case-insensitive,
 * `src/lib/rules/nickname.ts`) is only enforced for a genuinely new player.
 */
export async function findOrJoinGroupByArea(opts: {
  area: string;
  nickname: string;
  existingPlayerId?: string | null;
}): Promise<JoinByAreaResult> {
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

  if (opts.existingPlayerId) {
    const existing = await players.findOne({ _id: opts.existingPlayerId, groupId, leftAt: null });
    if (existing) {
      return { ok: true, groupId, playerId: existing._id, recoverySecret: "" };
    }
  }

  const nicknameKey = normalizeNicknameKey(opts.nickname);
  const taken = await players.findOne({ groupId, nicknameKey, leftAt: null });
  if (taken) {
    return { ok: false, reason: "nickname_taken" };
  }

  const playerId = newId();
  const recoverySecret = shortCode(24);
  await players.insertOne({
    _id: playerId,
    groupId,
    nickname: opts.nickname,
    nicknameKey,
    area: opts.area,
    recoverySecretHash: sha256Hex(recoverySecret),
    firstHoldDone: false,
    joinedAt: now,
    leftAt: null,
  });

  return { ok: true, groupId, playerId, recoverySecret };
}

export type JoinGroupByIdResult =
  | { ok: true; playerId: string; recoverySecret: string }
  | { ok: false; reason: "nickname_taken" };

/** Joining directly off a pass link (screen 2): the group is already known. */
export async function joinGroupById(opts: { groupId: string; nickname: string; area: string }): Promise<JoinGroupByIdResult> {
  const now = new Date();
  const players = await playersCol();

  const nicknameKey = normalizeNicknameKey(opts.nickname);
  const taken = await players.findOne({ groupId: opts.groupId, nicknameKey, leftAt: null });
  if (taken) {
    return { ok: false, reason: "nickname_taken" };
  }

  const playerId = newId();
  const recoverySecret = shortCode(24);
  await players.insertOne({
    _id: playerId,
    groupId: opts.groupId,
    nickname: opts.nickname,
    nicknameKey,
    area: opts.area,
    recoverySecretHash: sha256Hex(recoverySecret),
    firstHoldDone: false,
    joinedAt: now,
    leftAt: null,
  });
  return { ok: true, playerId, recoverySecret };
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
        recoverySecretHash: sha256Hex(newId()),
      },
    },
  );
}
