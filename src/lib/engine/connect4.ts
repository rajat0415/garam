import { c4GamesCol, usersCol } from "@/lib/db/collections";
import { newId } from "@/lib/auth/ids";
import { emptyBoard } from "@/lib/rules/connect4";
import { GARAM_CONFIG } from "@/lib/config";
import { removeUserFromRooms, syncRoomAfterJoin } from "./c4Rooms";
import type { C4GameDoc, C4Status } from "@/types/domain";

const ACTIVE_STATUSES: C4Status[] = ["waiting", "active"];

/**
 * Matches a player into a Connect 4 game -- global matchmaking, not scoped to
 * area (changed by explicit user decision: the GPS step no longer runs
 * before /games, and Connect4/Jodi matchmaking never depended on real-world
 * proximity in any gameplay-relevant way, just who happened to be nearby).
 * Resumes a game they're already in, joins someone else's single-player
 * waiting game (from anywhere), or starts a new waiting one. The join step is
 * one atomic findOneAndUpdate filtered on `status: "waiting"` and "not
 * already a player here" -- the same race-safety pattern as every other
 * shared-state transition in this app -- so two people can't both become
 * "player 2" of the same game. Nickname comes from the signed-in account,
 * which is globally unique, so the old per-game nickname-clash check is no
 * longer needed.
 *
 * This is the one piece of Connect4 that's still DB-first (matchmaking
 * happens before a room exists, and happens rarely compared to moves) --
 * once a second player joins, syncRoomAfterJoin pushes the fresh doc into
 * any already-connected in-memory room so player 1 sees it live.
 */
export async function findOrJoinC4Game(opts: { userId: string }): Promise<{ gameId: string }> {
  const games = await c4GamesCol();
  const now = new Date();

  const user = await (await usersCol()).findOne({ _id: opts.userId });
  if (!user?.nickname || !user.nicknameKey) {
    throw new Error("Account has no nickname yet");
  }
  const nickname = user.nickname;
  const nicknameKey = user.nicknameKey;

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
    {
      $push: { players: { userId: opts.userId, nickname, nicknameKey, lastSeenAt: now, disconnectedSince: null } },
      $set: { status: "active", turnSlot: 1, updatedAt: now },
    },
    { returnDocument: "after" },
  );
  if (joined) {
    await syncRoomAfterJoin(joined._id);
    return { gameId: joined._id };
  }

  const gameId = newId();
  await games.insertOne({
    _id: gameId,
    status: "waiting",
    board: emptyBoard(),
    players: [{ userId: opts.userId, nickname, nicknameKey, lastSeenAt: now, disconnectedSince: null }],
    turnSlot: 1,
    winnerSlot: null,
    lastMove: null,
    winningLine: null,
    version: 0,
    createdAt: now,
    updatedAt: now,
  });
  return { gameId };
}

/**
 * Credits the Connect4 result (win/loss/draw + points) to both accounts.
 * Called exactly once per game by c4Rooms' save queue, right after the
 * atomic DB write that first moves a game into a terminal status succeeds
 * (filtered on "not already terminal" so a retry or restart never
 * double-credits).
 */
export async function creditC4Result(game: C4GameDoc): Promise<void> {
  const { win, draw, loss } = GARAM_CONFIG.c4Points;
  const users = await usersCol();

  if (game.status === "draw") {
    await Promise.all(
      game.players.map((p) =>
        users.updateOne({ _id: p.userId }, { $inc: { c4Draws: 1, c4Points: draw } }),
      ),
    );
    return;
  }

  if ((game.status === "won" || game.status === "abandoned") && game.winnerSlot) {
    const winnerIndex = game.winnerSlot - 1;
    await Promise.all(
      game.players.map((p, i) =>
        users.updateOne(
          { _id: p.userId },
          i === winnerIndex
            ? { $inc: { c4Wins: 1, c4Points: win } }
            : { $inc: { c4Losses: 1, c4Points: loss } },
        ),
      ),
    );
  }
}

/**
 * Account deletion: forfeits/cancels any room this account is currently live
 * in (through the room engine, same as "End game" -- see removeUserFromRooms),
 * then wipes their nickname from every game doc they ever appeared in,
 * finished or not, since it's stored inline on the game rather than in a
 * separate player row.
 */
export async function removeUserFromC4Games(userId: string): Promise<void> {
  await removeUserFromRooms(userId);

  const games = await c4GamesCol();
  await games.updateMany(
    { "players.userId": userId },
    { $set: { "players.$[elem].nickname": "(deleted)" } },
    { arrayFilters: [{ "elem.userId": userId }] },
  );
}
