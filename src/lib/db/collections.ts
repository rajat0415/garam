import type { Collection } from "mongodb";
import { getDb } from "./client";
import type {
  C4GameDoc,
  CoreDoc,
  GroupDoc,
  HoldDoc,
  JodiGameDoc,
  PaanchChallengeDoc,
  PaanchDailyPlayDoc,
  PaanchGameDoc,
  PaanchWordHistoryDoc,
  PassLinkDoc,
  PlayerDoc,
  StreakDayDoc,
  UserDoc,
} from "@/types/domain";

let indexesEnsured = false;

async function ensureIndexes(): Promise<void> {
  if (indexesEnsured) return;
  const db = await getDb();
  // Leftover from the pre-Google-auth anonymous-recovery schema -- recoverySecretHash
  // no longer exists on PlayerDoc, so this unique index rejects every second insert.
  await db
    .collection("players")
    .dropIndex("recoverySecretHash_1")
    .catch(() => {});
  // Connect4/Jodi dropped area-based matchmaking in favor of global matchmaking --
  // these indexes keyed on areaKey no longer match any query.
  await db
    .collection("c4Games")
    .dropIndex("areaKey_1_status_1")
    .catch(() => {});
  await db
    .collection("c4Games")
    .dropIndex("areaKey_1_players.userId_1_status_1")
    .catch(() => {});
  await db
    .collection("jodiGames")
    .dropIndex("areaKey_1_status_1")
    .catch(() => {});
  await db
    .collection("jodiGames")
    .dropIndex("areaKey_1_players.userId_1_status_1")
    .catch(() => {});
  await Promise.all([
    db.collection<UserDoc>("users").createIndex({ googleSub: 1 }, { unique: true }),
    db.collection<UserDoc>("users").createIndex(
      { nicknameKey: 1 },
      { unique: true, partialFilterExpression: { nicknameKey: { $type: "string" } } },
    ),
    db.collection<UserDoc>("users").createIndex({ lastActiveAt: -1 }),
    db.collection<GroupDoc>("groups").createIndex({ inviteCode: 1 }, { unique: true }),
    db.collection<GroupDoc>("groups").createIndex({ areaKey: 1 }, { unique: true }),
    db.collection<PlayerDoc>("players").createIndex({ groupId: 1 }),
    db.collection<PlayerDoc>("players").createIndex({ groupId: 1, userId: 1 }),
    db.collection<HoldDoc>("holds").createIndex({ groupId: 1, playerId: 1, startedAt: -1 }),
    db.collection<HoldDoc>("holds").createIndex({ groupId: 1, startedAt: -1 }),
    db.collection<PassLinkDoc>("passLinks").createIndex({ token: 1 }, { unique: true }),
    db.collection<StreakDayDoc>("streakDays").createIndex({ groupId: 1, dayNumber: -1 }),
    db.collection<C4GameDoc>("c4Games").createIndex({ status: 1 }),
    db.collection<C4GameDoc>("c4Games").createIndex({ "players.userId": 1, status: 1 }),
    db.collection<JodiGameDoc>("jodiGames").createIndex({ status: 1 }),
    db.collection<JodiGameDoc>("jodiGames").createIndex({ "players.userId": 1, status: 1 }),
    db.collection<PaanchGameDoc>("paanchGames").createIndex({ status: 1 }),
    db.collection<PaanchGameDoc>("paanchGames").createIndex({ "players.userId": 1, status: 1 }),
    db.collection<PaanchGameDoc>("paanchGames").createIndex({ areaKey: 1, status: 1 }),
    db.collection<PaanchWordHistoryDoc>("paanchWordHistory").createIndex({ userId: 1, word: 1 }, { unique: true }),
    db.collection<PaanchDailyPlayDoc>("paanchDailyPlays").createIndex({ userId: 1, dateKey: 1 }, { unique: true }),
    db.collection<PaanchChallengeDoc>("paanchChallenges").createIndex({ gameId: 1 }),
  ]);
  indexesEnsured = true;
}

export async function usersCol(): Promise<Collection<UserDoc>> {
  await ensureIndexes();
  const db = await getDb();
  return db.collection<UserDoc>("users");
}

export async function groupsCol(): Promise<Collection<GroupDoc>> {
  await ensureIndexes();
  const db = await getDb();
  return db.collection<GroupDoc>("groups");
}

export async function coresCol(): Promise<Collection<CoreDoc>> {
  await ensureIndexes();
  const db = await getDb();
  return db.collection<CoreDoc>("cores");
}

export async function playersCol(): Promise<Collection<PlayerDoc>> {
  await ensureIndexes();
  const db = await getDb();
  return db.collection<PlayerDoc>("players");
}

export async function holdsCol(): Promise<Collection<HoldDoc>> {
  await ensureIndexes();
  const db = await getDb();
  return db.collection<HoldDoc>("holds");
}

export async function passLinksCol(): Promise<Collection<PassLinkDoc>> {
  await ensureIndexes();
  const db = await getDb();
  return db.collection<PassLinkDoc>("passLinks");
}

export async function streakDaysCol(): Promise<Collection<StreakDayDoc>> {
  await ensureIndexes();
  const db = await getDb();
  return db.collection<StreakDayDoc>("streakDays");
}

export async function c4GamesCol(): Promise<Collection<C4GameDoc>> {
  await ensureIndexes();
  const db = await getDb();
  return db.collection<C4GameDoc>("c4Games");
}

export async function jodiGamesCol(): Promise<Collection<JodiGameDoc>> {
  await ensureIndexes();
  const db = await getDb();
  return db.collection<JodiGameDoc>("jodiGames");
}

export async function paanchGamesCol(): Promise<Collection<PaanchGameDoc>> {
  await ensureIndexes();
  const db = await getDb();
  return db.collection<PaanchGameDoc>("paanchGames");
}

export async function paanchWordHistoryCol(): Promise<Collection<PaanchWordHistoryDoc>> {
  await ensureIndexes();
  const db = await getDb();
  return db.collection<PaanchWordHistoryDoc>("paanchWordHistory");
}

export async function paanchDailyPlaysCol(): Promise<Collection<PaanchDailyPlayDoc>> {
  await ensureIndexes();
  const db = await getDb();
  return db.collection<PaanchDailyPlayDoc>("paanchDailyPlays");
}

export async function paanchChallengesCol(): Promise<Collection<PaanchChallengeDoc>> {
  await ensureIndexes();
  const db = await getDb();
  return db.collection<PaanchChallengeDoc>("paanchChallenges");
}
