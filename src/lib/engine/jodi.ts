import { jodiGamesCol, usersCol } from "@/lib/db/collections";
import { newId } from "@/lib/auth/ids";
import { JODI_CARDS, JODI_SYMBOLS, jodiRematchStarter, shuffleJodiBoard } from "@/lib/rules/jodi";
import { GARAM_CONFIG } from "@/lib/config";
import { removeUserFromRooms, syncRoomAfterJoin } from "./jodiRooms";
import type { JodiGameDoc, JodiStatus } from "@/types/domain";

/**
 * Jodi's live match state lives in server memory now (see jodiRooms.ts),
 * mirroring Connect4's design exactly. This file keeps only what's still
 * genuinely DB-first: matchmaking (happens before a room exists, and happens
 * rarely compared to flips), crediting the final result (called by
 * jodiRooms' save queue), rematches (a fresh game doc, same as a brand-new
 * match), and account deletion.
 */

const ACTIVE_STATUSES: JodiStatus[] = ["waiting", "active"];

function freshGameFields(opts: {
  gameId: string;
  players: JodiGameDoc["players"];
  startedBySlot: 1 | 2;
  now: Date;
}): JodiGameDoc {
  const board = shuffleJodiBoard(JODI_SYMBOLS);
  return {
    _id: opts.gameId,
    status: "active",
    board,
    revealed: Array(JODI_CARDS).fill(false),
    revealedBy: Array(JODI_CARDS).fill(null),
    open: [],
    pendingMismatchAt: null,
    scores: [0, 0],
    turnSlot: opts.startedBySlot,
    pairsFound: 0,
    winnerSlot: null,
    players: opts.players,
    startedBySlot: opts.startedBySlot,
    turnStartedAt: opts.now,
    flipLog: [],
    version: 0,
    createdAt: opts.now,
    updatedAt: opts.now,
  };
}

function freshPlayerSlot(opts: { userId: string; nickname: string; nicknameKey: string; now: Date }): JodiGameDoc["players"][number] {
  return {
    userId: opts.userId,
    nickname: opts.nickname,
    nicknameKey: opts.nicknameKey,
    lastSeenAt: null,
    disconnectedSince: null,
    seenFlipCount: 0,
  };
}

/**
 * Matches a player into a Jodi game: resumes one they're already in, joins
 * someone else's single-player waiting game globally, or starts a new one --
 * same get-or-create spirit as Connect4's findOrJoinC4Game. Once a room
 * exists in memory for the returned gameId (the next WebSocket connect, or
 * syncRoomAfterJoin below), that room's save queue is the only thing that
 * ever writes to this game's doc again -- this function's own writes all
 * happen before any room exists.
 */
export async function findOrJoinJodiGame(opts: { userId: string }): Promise<{ gameId: string }> {
  const games = await jodiGamesCol();
  const now = new Date();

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
      players: { $size: 1 },
      "players.userId": { $ne: opts.userId },
    },
    [
      {
        $set: {
          players: { $concatArrays: ["$players", [freshPlayerSlot({ userId: opts.userId, nickname, nicknameKey, now })]] },
          status: "active",
          startedBySlot: { $cond: [{ $lt: [{ $rand: {} }, 0.5] }, 1, 2] },
          turnStartedAt: now,
          updatedAt: now,
        },
      },
      { $set: { turnSlot: "$startedBySlot" } },
    ],
    { returnDocument: "after" },
  );
  if (joined) {
    await syncRoomAfterJoin(joined._id);
    return { gameId: joined._id };
  }

  const gameId = newId();
  const game = freshGameFields({
    gameId,
    startedBySlot: 1, // placeholder -- the real match doesn't start until a second player joins, above
    now,
    players: [freshPlayerSlot({ userId: opts.userId, nickname, nicknameKey, now })],
  });
  game.status = "waiting";
  await games.insertOne(game);
  return { gameId };
}

/**
 * Credits the Jodi result (win/loss/draw + points) to both accounts. Called
 * exactly once per game by jodiRooms' save queue, right after the atomic DB
 * write that first moves a game into a terminal status succeeds (filtered on
 * "not already terminal" so a retry or restart never double-credits).
 */
export async function creditJodiResult(game: JodiGameDoc): Promise<void> {
  const { win, draw, loss } = GARAM_CONFIG.jodiPoints;
  const users = await usersCol();

  if (game.status === "draw") {
    await Promise.all(game.players.map((p) => users.updateOne({ _id: p.userId }, { $inc: { jodiDraws: 1, jodiPoints: draw } })));
    return;
  }

  if ((game.status === "won" || game.status === "abandoned") && game.winnerSlot) {
    const winnerIndex = game.winnerSlot - 1;
    await Promise.all(
      game.players.map((p, i) =>
        users.updateOne(
          { _id: p.userId },
          i === winnerIndex ? { $inc: { jodiWins: 1, jodiPoints: win } } : { $inc: { jodiLosses: 1, jodiPoints: loss } },
        ),
      ),
    );
  }
}

export type JodiRematchResult = { ok: true; gameId: string } | { ok: false; reason: "not_found" | "not_a_player" | "not_finished" };

/** Starts a fresh match between the same two players, alternating who starts per the spec. */
export async function rematchJodiGame(opts: { gameId: string; userId: string }): Promise<JodiRematchResult> {
  const games = await jodiGamesCol();
  const previous = await games.findOne({ _id: opts.gameId });
  if (!previous) return { ok: false, reason: "not_found" };
  if (previous.players.findIndex((p) => p.userId === opts.userId) === -1) return { ok: false, reason: "not_a_player" };
  if (previous.status !== "won" && previous.status !== "draw" && previous.status !== "abandoned") {
    return { ok: false, reason: "not_finished" };
  }

  const now = new Date();
  const gameId = newId();
  const startedBySlot = jodiRematchStarter(previous.startedBySlot);
  const players = previous.players.map((p) => ({
    ...p,
    lastSeenAt: null,
    disconnectedSince: null,
    seenFlipCount: 0,
  }));

  const game = freshGameFields({ gameId, startedBySlot, now, players });
  await games.insertOne(game);
  return { ok: true, gameId };
}

/**
 * Account deletion: forfeits/cancels any room this account is currently live
 * in (through the room engine, same as "End game" -- see removeUserFromRooms),
 * then anonymizes their nickname everywhere it's stored inline.
 */
export async function removeUserFromJodiGames(userId: string): Promise<void> {
  await removeUserFromRooms(userId);

  const games = await jodiGamesCol();
  await games.updateMany(
    { "players.userId": userId },
    { $set: { "players.$[elem].nickname": "(deleted)" } },
    { arrayFilters: [{ "elem.userId": userId }] },
  );
}
