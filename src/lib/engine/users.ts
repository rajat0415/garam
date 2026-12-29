import { usersCol, playersCol } from "@/lib/db/collections";
import { newId } from "@/lib/auth/ids";
import { normalizeNicknameKey } from "@/lib/rules/nickname";
import { leaveGroupAndDeleteData } from "@/lib/engine/groups";
import { removeUserFromC4Games } from "@/lib/engine/connect4";
import { removeUserFromJodiGames } from "@/lib/engine/jodi";
import type { UserDoc } from "@/types/domain";

/** First Google sign-in creates the account; every later one just refreshes the email. */
export async function findOrCreateUserByGoogle(opts: { googleSub: string; email: string }): Promise<UserDoc> {
  const users = await usersCol();
  const now = new Date();
  const user = await users.findOneAndUpdate(
    { googleSub: opts.googleSub },
    {
      $set: { email: opts.email, updatedAt: now },
      $setOnInsert: {
        _id: newId(),
        googleSub: opts.googleSub,
        nickname: null,
        nicknameKey: null,
        garamPoints: 0,
        c4Wins: 0,
        c4Losses: 0,
        c4Draws: 0,
        c4Points: 0,
        jodiWins: 0,
        jodiLosses: 0,
        jodiDraws: 0,
        jodiPoints: 0,
        createdAt: now,
      },
    },
    { upsert: true, returnDocument: "after" },
  );
  return user!;
}

export type SetNicknameResult = { ok: true } | { ok: false; reason: "nickname_taken" };

/** Used both for the one-time onboarding step and later changes from the profile popup. Nickname is globally unique (unique partial index on nicknameKey). */
export async function setNickname(userId: string, nickname: string): Promise<SetNicknameResult> {
  const users = await usersCol();
  const nicknameKey = normalizeNicknameKey(nickname);
  try {
    await users.updateOne({ _id: userId }, { $set: { nickname, nicknameKey, updatedAt: new Date() } });
    return { ok: true };
  } catch (err) {
    if (isDuplicateKeyError(err)) return { ok: false, reason: "nickname_taken" };
    throw err;
  }
}

function isDuplicateKeyError(err: unknown): boolean {
  return typeof err === "object" && err !== null && "code" in err && (err as { code?: number }).code === 11000;
}

export interface PublicProfile {
  nickname: string;
  garamPoints: number;
  c4Wins: number;
  c4Losses: number;
  c4Draws: number;
  c4Points: number;
  jodiWins: number;
  jodiLosses: number;
  jodiDraws: number;
  jodiPoints: number;
  overallPoints: number;
}

/** Null if the account exists but hasn't finished the one-time nickname step yet. */
export async function getPublicProfile(userId: string): Promise<PublicProfile | null> {
  const users = await usersCol();
  const user = await users.findOne({ _id: userId });
  if (!user || !user.nickname) return null;
  return {
    nickname: user.nickname,
    garamPoints: user.garamPoints,
    c4Wins: user.c4Wins,
    c4Losses: user.c4Losses,
    c4Draws: user.c4Draws,
    c4Points: user.c4Points,
    jodiWins: user.jodiWins,
    jodiLosses: user.jodiLosses,
    jodiDraws: user.jodiDraws,
    jodiPoints: user.jodiPoints,
    overallPoints: user.garamPoints + user.c4Points + user.jodiPoints,
  };
}

/**
 * Full account deletion: leaves every GARAM group the account is still in
 * (deletes that personal data, same as the existing "leave group" flow),
 * ends and anonymizes every Connect 4 game, then removes the account itself.
 * Freeing `nicknameKey` and `googleSub` this way means the same nickname or
 * Google account could be used again to sign up fresh afterward.
 */
export async function deleteAccount(userId: string): Promise<void> {
  const players = await playersCol();
  const activePlayers = await players.find({ userId, leftAt: null }).toArray();
  for (const player of activePlayers) {
    await leaveGroupAndDeleteData(player);
  }

  await removeUserFromC4Games(userId);
  await removeUserFromJodiGames(userId);

  const users = await usersCol();
  await users.deleteOne({ _id: userId });
}
