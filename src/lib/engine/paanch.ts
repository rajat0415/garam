import { paanchChallengesCol, paanchDailyPlaysCol, paanchGamesCol, paanchWordHistoryCol, usersCol } from "@/lib/db/collections";
import { newId } from "@/lib/auth/ids";
import { normalizeAreaKey } from "@/lib/rules/area";
import { pickSecretWord, paanchDateKey, paanchDailyIndexFor, paanchDailyPoints, type PaanchMark } from "@/lib/rules/paanch";
import { PAANCH_SECRET_WORDS } from "@/lib/words/paanchSecrets";
import { PAANCH_DAILY_WORDS } from "@/lib/words/paanchDaily";
import { GARAM_CONFIG } from "@/lib/config";
import { removeUserFromPaanchRooms, syncRoomAfterJoin } from "./paanchRooms";
import type { PaanchGameDoc, PaanchGuessEntry, PaanchStatus } from "@/types/domain";

const ACTIVE_STATUSES: PaanchStatus[] = ["waiting", "active"];

/** Loads each account's full played-word set with its last-played epoch ms, for pickSecretWord. */
async function loadHistory(userIds: string[]): Promise<Map<string, Map<string, number>>> {
  const col = await paanchWordHistoryCol();
  const rows = await col.find({ userId: { $in: userIds } }).toArray();
  const history = new Map<string, Map<string, number>>();
  for (const userId of userIds) history.set(userId, new Map());
  for (const row of rows) {
    history.get(row.userId)!.set(row.word, row.lastPlayedAt.getTime());
  }
  return history;
}

async function recordWordsPlayed(userIds: string[], word: string, now: Date): Promise<void> {
  const col = await paanchWordHistoryCol();
  await Promise.all(
    userIds.map((userId) =>
      col.updateOne({ userId, word }, { $set: { _id: `${userId}:${word}`, userId, word, lastPlayedAt: now } }, { upsert: true }),
    ),
  );
}

/** Picks a secret word for these accounts (1 for practice, 2 for a match) and records it as played by all of them. */
export async function pickAndRecordSecretWord(userIds: string[], now = new Date()): Promise<string> {
  const history = await loadHistory(userIds);
  const word = pickSecretWord(PAANCH_SECRET_WORDS, history, userIds);
  await recordWordsPlayed(userIds, word, now);
  return word;
}

function freshPlayerSlot(opts: { userId: string; nickname: string; nicknameKey: string; now: Date }) {
  return {
    userId: opts.userId,
    nickname: opts.nickname,
    nicknameKey: opts.nicknameKey,
    lastSeenAt: opts.now,
    disconnectedSince: null,
    guesses: [] as PaanchGuessEntry[],
    finished: false,
    rematchReady: false,
  };
}

/**
 * Matches a player into a Paanch game, scoped by area (unlike Connect4/Jodi's
 * global matchmaking -- see CLAUDE.md's "Location" section): resumes a game
 * they're already in, joins the next other player's single-player waiting
 * game in the same area, or starts a new waiting one. The secret word isn't
 * picked here -- it's picked once a room actually forms both players (see
 * paanchRooms.ts), same "only after both joined" moment as Jodi's
 * startedBySlot pick.
 */
export async function findOrJoinPaanchGame(opts: { userId: string; area: string }): Promise<{ gameId: string }> {
  const games = await paanchGamesCol();
  const now = new Date();
  const areaKey = normalizeAreaKey(opts.area);

  const user = await (await usersCol()).findOne({ _id: opts.userId });
  if (!user?.nickname || !user.nicknameKey) {
    throw new Error("Account has no nickname yet");
  }
  const { nickname, nicknameKey } = user;

  const existing = await games.findOne(
    { status: { $in: ACTIVE_STATUSES }, "players.userId": opts.userId },
    { sort: { createdAt: -1 } },
  );
  if (existing) return { gameId: existing._id };

  const joined = await games.findOneAndUpdate(
    {
      status: "waiting",
      areaKey,
      players: { $size: 1 },
      "players.userId": { $ne: opts.userId },
    },
    {
      $push: { players: freshPlayerSlot({ userId: opts.userId, nickname, nicknameKey, now }) },
      $set: { updatedAt: now },
    },
    { returnDocument: "after" },
  );
  if (joined) {
    await activatePaanchGame(joined._id);
    return { gameId: joined._id };
  }

  const gameId = newId();
  await games.insertOne({
    _id: gameId,
    status: "waiting",
    areaKey,
    secretWord: "", // picked once the second player actually joins the room -- see paanchRooms.ts
    players: [freshPlayerSlot({ userId: opts.userId, nickname, nicknameKey, now })],
    winnerSlot: null,
    countdownEndsAt: null,
    version: 0,
    createdAt: now,
    updatedAt: now,
  });
  return { gameId };
}

/**
 * Creates a fresh "waiting" game plus a shareable challenge token -- no area
 * involved, since the invited friend fills the second slot directly.
 */
export async function createPaanchChallenge(opts: { userId: string }): Promise<{ token: string }> {
  const user = await (await usersCol()).findOne({ _id: opts.userId });
  if (!user?.nickname || !user.nicknameKey) {
    throw new Error("Account has no nickname yet");
  }
  const now = new Date();
  const gameId = newId();
  const games = await paanchGamesCol();
  await games.insertOne({
    _id: gameId,
    status: "waiting",
    areaKey: null,
    secretWord: "",
    players: [freshPlayerSlot({ userId: opts.userId, nickname: user.nickname, nicknameKey: user.nicknameKey, now })],
    winnerSlot: null,
    countdownEndsAt: null,
    version: 0,
    createdAt: now,
    updatedAt: now,
  });

  const token = newId();
  const challenges = await paanchChallengesCol();
  await challenges.insertOne({ _id: token, gameId, fromUserId: opts.userId, createdAt: now });
  return { token };
}

export interface PaanchChallengePreview {
  gameId: string;
  fromNickname: string;
  full: boolean;
}

/** Read-only -- safe for a WhatsApp link-preview GET to call; never mutates (see linkPreviewGuard.ts). */
export async function getPaanchChallengePreview(token: string): Promise<PaanchChallengePreview | null> {
  const challenges = await paanchChallengesCol();
  const challenge = await challenges.findOne({ _id: token });
  if (!challenge) return null;

  const games = await paanchGamesCol();
  const game = await games.findOne({ _id: challenge.gameId });
  if (!game) return null;

  const fromPlayer = game.players.find((p) => p.userId === challenge.fromUserId);
  return {
    gameId: challenge.gameId,
    fromNickname: fromPlayer?.nickname ?? "A friend",
    full: game.players.length >= 2,
  };
}

export type AcceptChallengeResult = { ok: true; gameId: string } | { ok: false; reason: "not_found" | "match_full" | "own_challenge" };

/** Only this mutates -- joins the accepting account as slot 2. A third visitor after that gets match_full. */
export async function acceptPaanchChallenge(token: string, userId: string): Promise<AcceptChallengeResult> {
  const challenges = await paanchChallengesCol();
  const challenge = await challenges.findOne({ _id: token });
  if (!challenge) return { ok: false, reason: "not_found" };
  if (challenge.fromUserId === userId) return { ok: false, reason: "own_challenge" };

  const user = await (await usersCol()).findOne({ _id: userId });
  if (!user?.nickname || !user.nicknameKey) return { ok: false, reason: "not_found" };

  const now = new Date();
  const games = await paanchGamesCol();
  const joined = await games.findOneAndUpdate(
    { _id: challenge.gameId, status: "waiting", players: { $size: 1 }, "players.userId": { $ne: userId } },
    {
      $push: { players: freshPlayerSlot({ userId, nickname: user.nickname, nicknameKey: user.nicknameKey, now }) },
      $set: { updatedAt: now },
    },
    { returnDocument: "after" },
  );
  if (!joined) {
    const existing = await games.findOne({ _id: challenge.gameId });
    if (existing?.players.some((p) => p.userId === userId)) return { ok: true, gameId: challenge.gameId };
    return { ok: false, reason: "match_full" };
  }

  await activatePaanchGame(joined._id);
  return { ok: true, gameId: joined._id };
}

/**
 * Picks and records the secret word, then atomically flips the game from
 * "waiting" to "active" with a fresh countdown -- filtered on "still waiting
 * with exactly 2 players" so this can never double-activate a game (e.g. two
 * near-simultaneous callers racing after the same $push). Pushes the fresh
 * state into any already-connected in-memory room, same as Jodi/Connect4's
 * syncRoomAfterJoin.
 */
async function activatePaanchGame(gameId: string): Promise<void> {
  const games = await paanchGamesCol();
  const doc = await games.findOne({ _id: gameId });
  if (!doc || doc.status !== "waiting" || doc.players.length !== 2) return;

  const now = new Date();
  const secretWord = await pickAndRecordSecretWord(doc.players.map((p) => p.userId), now);
  const countdownEndsAt = new Date(now.getTime() + GARAM_CONFIG.paanch.countdownMs);

  const activated = await games.findOneAndUpdate(
    { _id: gameId, status: "waiting", players: { $size: 2 } },
    { $set: { status: "active", secretWord, countdownEndsAt, updatedAt: now } },
    { returnDocument: "after" },
  );
  if (activated) await syncRoomAfterJoin(gameId);
}

/**
 * Credits the Paanch result (win/loss/draw + points) to both accounts.
 * Called exactly once per game by paanchRooms' save queue, right after the
 * atomic DB write that first moves a game into a terminal status succeeds.
 * Practice and daily modes never call this -- see creditPaanchDailyResult
 * for the separate daily scoring path.
 */
export async function creditPaanchResult(game: PaanchGameDoc): Promise<void> {
  const { win, draw, loss } = GARAM_CONFIG.paanchPoints;
  const users = await usersCol();

  if (game.status === "draw") {
    await Promise.all(game.players.map((p) => users.updateOne({ _id: p.userId }, { $inc: { paanchDraws: 1, paanchPoints: draw } })));
    return;
  }

  if ((game.status === "won" || game.status === "abandoned") && game.winnerSlot) {
    const winnerIndex = game.winnerSlot - 1;
    await Promise.all(
      game.players.map((p, i) =>
        users.updateOne({ _id: p.userId }, i === winnerIndex ? { $inc: { paanchWins: 1, paanchPoints: win } } : { $inc: { paanchLosses: 1, paanchPoints: loss } }),
      ),
    );
  }
}

/** Account deletion: forfeit/cancel any room this account is currently live in, then wipe their nickname from every game doc. */
export async function removeUserFromPaanchGames(userId: string): Promise<void> {
  await removeUserFromPaanchRooms(userId);

  const games = await paanchGamesCol();
  await games.updateMany(
    { "players.userId": userId },
    { $set: { "players.$[elem].nickname": "(deleted)" } },
    { arrayFilters: [{ "elem.userId": userId }] },
  );

  const history = await paanchWordHistoryCol();
  await history.deleteMany({ userId });

  const dailyPlays = await paanchDailyPlaysCol();
  await dailyPlays.deleteMany({ userId });
}

// --- Practice mode (solo, no live room, no points) ---

export async function pickPracticeWord(userId: string): Promise<string> {
  return pickAndRecordSecretWord([userId]);
}

// --- Daily mode (shared word, no live room, no opponent) ---

export function dailyWordFor(now: Date): string {
  const idx = paanchDailyIndexFor(now, PAANCH_DAILY_WORDS.length);
  return PAANCH_DAILY_WORDS[idx];
}

export type DailyPlayResult = { ok: true; alreadyPlayed: false } | { ok: false; alreadyPlayed: true };

/** One play per account per Asia/Kolkata day -- the unique index on (userId, dateKey) makes the insert itself the race-safe guard. */
export async function recordDailyPlay(opts: {
  userId: string;
  guesses: PaanchGuessEntry[];
  wonOnTry: number | null;
}): Promise<DailyPlayResult> {
  const now = new Date();
  const dateKey = paanchDateKey(now);
  const pointsEarned = paanchDailyPoints(opts.wonOnTry, GARAM_CONFIG.paanchDailyPoints);
  const dailyPlays = await paanchDailyPlaysCol();
  try {
    await dailyPlays.insertOne({
      _id: `${opts.userId}:${dateKey}`,
      userId: opts.userId,
      dateKey,
      guesses: opts.guesses,
      result: opts.wonOnTry !== null ? "won" : "lost",
      pointsEarned,
      playedAt: now,
    });
  } catch (err) {
    if (isDuplicateKeyError(err)) return { ok: false, alreadyPlayed: true };
    throw err;
  }
  if (pointsEarned > 0) {
    const users = await usersCol();
    await users.updateOne({ _id: opts.userId }, { $inc: { paanchPoints: pointsEarned } });
  }
  return { ok: true, alreadyPlayed: false };
}

export async function getTodaysDailyPlay(userId: string, now = new Date()) {
  const dailyPlays = await paanchDailyPlaysCol();
  return dailyPlays.findOne({ userId, dateKey: paanchDateKey(now) });
}

function isDuplicateKeyError(err: unknown): boolean {
  return typeof err === "object" && err !== null && "code" in err && (err as { code?: number }).code === 11000;
}

export type { PaanchMark };
