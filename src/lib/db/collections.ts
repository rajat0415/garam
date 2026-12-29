import type { Collection } from "mongodb";
import { getDb } from "./client";
import type { C4GameDoc, CoreDoc, GroupDoc, HoldDoc, PassLinkDoc, PlayerDoc, StreakDayDoc } from "@/types/domain";

let indexesEnsured = false;

async function ensureIndexes(): Promise<void> {
  if (indexesEnsured) return;
  const db = await getDb();
  await Promise.all([
    db.collection<GroupDoc>("groups").createIndex({ inviteCode: 1 }, { unique: true }),
    db.collection<GroupDoc>("groups").createIndex({ areaKey: 1 }, { unique: true }),
    db.collection<PlayerDoc>("players").createIndex({ groupId: 1 }),
    db.collection<PlayerDoc>("players").createIndex({ recoverySecretHash: 1 }, { unique: true }),
    db.collection<HoldDoc>("holds").createIndex({ groupId: 1, playerId: 1, startedAt: -1 }),
    db.collection<HoldDoc>("holds").createIndex({ groupId: 1, startedAt: -1 }),
    db.collection<PassLinkDoc>("passLinks").createIndex({ token: 1 }, { unique: true }),
    db.collection<StreakDayDoc>("streakDays").createIndex({ groupId: 1, dayNumber: -1 }),
    db.collection<C4GameDoc>("c4Games").createIndex({ areaKey: 1, status: 1 }),
    db.collection<C4GameDoc>("c4Games").createIndex({ areaKey: 1, "players.userId": 1, status: 1 }),
  ]);
  indexesEnsured = true;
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
