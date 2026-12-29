import { c4GamesCol, usersCol } from "@/lib/db/collections";
import { newId } from "@/lib/auth/ids";
import { normalizeAreaKey } from "@/lib/rules/area";
import { dropPiece, emptyBoard, findWinningLine, isBoardFull } from "@/lib/rules/connect4";
import { GARAM_CONFIG } from "@/lib/config";
import type { C4Cell, C4GameDoc, C4Status } from "@/types/domain";

const ACTIVE_STATUSES: C4Status[] = ["waiting", "active"];

/**
 * Matches a player into a Connect 4 game for their area: resumes a game
 * they're already in, joins someone else's single-player waiting game, or
 * starts a new waiting one. The join step is one atomic findOneAndUpdate
 * filtered on `status: "waiting"` and "not already a player here" -- the
 * same race-safety pattern as every other shared-state transition in this
 * app -- so two people can't both become "player 2" of the same game.
 * Nickname comes from the signed-in account, which is globally unique, so
 * the old per-game nickname-clash check is no longer needed.
 */
export async function findOrJoinC4Game(opts: { area: string; userId: string }): Promise<{ gameId: string }> {
  const games = await c4GamesCol();
  const areaKey = normalizeAreaKey(opts.area);
  const now = new Date();

  const user = await (await usersCol()).findOne({ _id: opts.userId });
  if (!user?.nickname || !user.nicknameKey) {
    throw new Error("Account has no nickname yet");
  }
  const nickname = user.nickname;
  const nicknameKey = user.nicknameKey;

  const existing = await games.findOne(
    { areaKey, status: { $in: ACTIVE_STATUSES }, "players.userId": opts.userId },
    { sort: { createdAt: -1 } },
  );
  if (existing) return { gameId: existing._id };

  const joined = await games.findOneAndUpdate(
    {
      areaKey,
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
  if (joined) return { gameId: joined._id };

  const gameId = newId();
  await games.insertOne({
    _id: gameId,
    areaKey,
    area: opts.area,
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
 * Records that `userId` was just seen (a view poll or a move), clearing any
 * disconnect timer. The filter only matches a player whose heartbeat is
 * actually stale (or who's mid-disconnect) -- a poll that finds nothing to
 * update writes nothing at all, so the common case (polling every 1-2s, but
 * only needing a fresh heartbeat every presenceHeartbeatMinIntervalMs) skips
 * the write-concern round trip instead of paying it on every single poll.
 */
async function touchPresence(gameId: string, userId: string, now: Date): Promise<void> {
  const games = await c4GamesCol();
  const staleBefore = new Date(now.getTime() - GARAM_CONFIG.presenceHeartbeatMinIntervalMs);
  await games.updateOne(
    {
      _id: gameId,
      players: {
        $elemMatch: {
          userId,
          $or: [{ lastSeenAt: { $lt: staleBefore } }, { disconnectedSince: { $ne: null } }],
        },
      },
    },
    { $set: { "players.$[elem].lastSeenAt": now, "players.$[elem].disconnectedSince": null } },
    { arrayFilters: [{ "elem.userId": userId }] },
  );
}

/**
 * Credits the Connect4 result (win/loss/draw + points) to both accounts.
 * Called exactly once per game, right after the atomic update that moves a
 * game into a terminal status ("won"/"draw"/"abandoned") succeeds -- so it
 * never double-credits even if resolvePresence runs again on a later read.
 */
async function creditC4Result(game: C4GameDoc): Promise<void> {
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
 * Lazy presence check, same spirit as GARAM's resolveLazyExpiry: no cron,
 * just recomputed on every read/action. Marks a player disconnected once
 * their last heartbeat goes stale, and -- if they stay stale past the grace
 * period -- ends the match in the other player's favor.
 */
async function resolvePresence(gameId: string, now: Date): Promise<C4GameDoc | null> {
  const games = await c4GamesCol();
  const game = await games.findOne({ _id: gameId });
  if (!game || game.status !== "active") return game;

  const { onlineTimeoutMs, disconnectGraceMs } = GARAM_CONFIG.c4Presence;

  for (const slot of game.players) {
    const lastSeen = slot.lastSeenAt ?? game.createdAt;
    const stale = now.getTime() - lastSeen.getTime() > onlineTimeoutMs;

    if (stale && !slot.disconnectedSince) {
      await games.updateOne(
        { _id: gameId, "players.userId": slot.userId },
        { $set: { "players.$[elem].disconnectedSince": now } },
        { arrayFilters: [{ "elem.userId": slot.userId }] },
      );
      slot.disconnectedSince = now;
    }

    if (slot.disconnectedSince && now.getTime() - slot.disconnectedSince.getTime() >= disconnectGraceMs) {
      const otherSlot = game.players.find((p) => p.userId !== slot.userId);
      const winnerIndex = otherSlot ? game.players.indexOf(otherSlot) : -1;
      const ended = await games.findOneAndUpdate(
        { _id: gameId, status: "active" },
        { $set: { status: "abandoned", winnerSlot: winnerIndex === -1 ? null : ((winnerIndex + 1) as 1 | 2), updatedAt: now } },
        { returnDocument: "after" },
      );
      if (ended) {
        await creditC4Result(ended);
        return ended;
      }
    }
  }

  return game;
}

export interface C4View {
  gameId: string;
  area: string;
  status: C4GameDoc["status"];
  board: C4Cell[][];
  turnSlot: 1 | 2;
  winnerSlot: 1 | 2 | null;
  yourSlot: 1 | 2 | null;
  players: Array<{ slot: 1 | 2; nickname: string; online: boolean; disconnectedForMs: number | null }>;
  /** The most recently dropped piece, highlighted client-side until the next move. Null before the first move. */
  lastMove: { row: number; col: number } | null;
  /** The 4+ connected cells that won the game, highlighted client-side. Null unless status is "won". */
  winningLine: Array<{ row: number; col: number }> | null;
  /** How long an opponent's silence must persist before they forfeit (ms); lets the client render a countdown. */
  disconnectGraceMs: number;
}

export async function getC4View(gameId: string, userId: string | null): Promise<C4View | null> {
  const now = new Date();
  if (userId) await touchPresence(gameId, userId, now);

  const game = await resolvePresence(gameId, now);
  if (!game) return null;

  const yourIndex = userId ? game.players.findIndex((p) => p.userId === userId) : -1;
  const yourSlot = yourIndex === -1 ? null : ((yourIndex + 1) as 1 | 2);

  return {
    gameId: game._id,
    area: game.area,
    status: game.status,
    board: game.board,
    turnSlot: game.turnSlot,
    winnerSlot: game.winnerSlot,
    yourSlot,
    players: game.players.map((p, i) => {
      const lastSeen = p.lastSeenAt ?? game.createdAt;
      const online = now.getTime() - lastSeen.getTime() <= GARAM_CONFIG.c4Presence.onlineTimeoutMs;
      const disconnectedForMs = p.disconnectedSince ? now.getTime() - p.disconnectedSince.getTime() : null;
      return { slot: (i + 1) as 1 | 2, nickname: p.nickname, online, disconnectedForMs };
    }),
    lastMove: game.lastMove,
    winningLine: game.winningLine,
    disconnectGraceMs: GARAM_CONFIG.c4Presence.disconnectGraceMs,
  };
}

export type C4EndResult = { ok: true } | { ok: false; reason: "not_found" | "not_a_player" };

/**
 * A player deliberately leaving ("End game"), as opposed to the lazy
 * presence timeout: a solo waiting lobby is just cancelled (nobody to
 * forfeit to), an active match is forfeited to the other player immediately
 * (no grace period -- this is an explicit choice, not a dropped connection),
 * and an already-finished game is left untouched.
 */
export async function endC4Game(opts: { gameId: string; userId: string }): Promise<C4EndResult> {
  const games = await c4GamesCol();
  const game = await games.findOne({ _id: opts.gameId });
  if (!game) return { ok: false, reason: "not_found" };

  const slotIndex = game.players.findIndex((p) => p.userId === opts.userId);
  if (slotIndex === -1) return { ok: false, reason: "not_a_player" };

  if (game.status === "waiting") {
    await games.deleteOne({ _id: opts.gameId, status: "waiting" });
    return { ok: true };
  }

  if (game.status === "active") {
    const mySlot = (slotIndex + 1) as 1 | 2;
    const otherSlot: 1 | 2 = mySlot === 1 ? 2 : 1;
    const ended = await games.findOneAndUpdate(
      { _id: opts.gameId, status: "active" },
      { $set: { status: "abandoned", winnerSlot: otherSlot, updatedAt: new Date() } },
      { returnDocument: "after" },
    );
    if (ended) await creditC4Result(ended);
  }

  return { ok: true };
}

/**
 * Account deletion: ends any game this account is still in (same consequence
 * as "End game" -- cancel a solo lobby, forfeit an active match), then wipes
 * their nickname from every game doc they ever appeared in, finished or not,
 * since it's stored inline on the game rather than in a separate player row.
 */
export async function removeUserFromC4Games(userId: string): Promise<void> {
  const games = await c4GamesCol();
  const live = await games.find({ "players.userId": userId, status: { $in: ACTIVE_STATUSES } }).toArray();
  for (const game of live) {
    await endC4Game({ gameId: game._id, userId });
  }

  await games.updateMany(
    { "players.userId": userId },
    { $set: { "players.$[elem].nickname": "(deleted)" } },
    { arrayFilters: [{ "elem.userId": userId }] },
  );
}

export type C4MoveResult =
  | { ok: true }
  | { ok: false; reason: "not_found" | "not_a_player" | "not_active" | "not_your_turn" | "column_full" | "conflict" };

export async function applyC4Move(opts: { gameId: string; userId: string; col: number }): Promise<C4MoveResult> {
  // TEMPORARY timing instrumentation -- remove once the move-latency cause is confirmed.
  const t0 = Date.now();
  const games = await c4GamesCol();
  const now = new Date();
  await touchPresence(opts.gameId, opts.userId, now);
  const t1 = Date.now();

  const game = await resolvePresence(opts.gameId, now);
  const t2 = Date.now();
  if (!game) return { ok: false, reason: "not_found" };

  const slotIndex = game.players.findIndex((p) => p.userId === opts.userId);
  if (slotIndex === -1) return { ok: false, reason: "not_a_player" };
  const mySlot = (slotIndex + 1) as 1 | 2;

  if (game.status !== "active") return { ok: false, reason: "not_active" };
  if (game.turnSlot !== mySlot) return { ok: false, reason: "not_your_turn" };

  const dropped = dropPiece(game.board, opts.col, mySlot);
  if (!dropped) return { ok: false, reason: "column_full" };

  const winningLine = findWinningLine(dropped.board, dropped.row, opts.col, mySlot);
  const nextStatus = winningLine ? "won" : isBoardFull(dropped.board) ? "draw" : "active";
  const otherSlot: 1 | 2 = mySlot === 1 ? 2 : 1;

  const updated = await games.findOneAndUpdate(
    { _id: opts.gameId, version: game.version, status: "active" },
    {
      $set: {
        board: dropped.board,
        turnSlot: otherSlot,
        status: nextStatus,
        winnerSlot: winningLine ? mySlot : null,
        lastMove: { row: dropped.row, col: opts.col },
        winningLine,
        version: game.version + 1,
        updatedAt: new Date(),
      },
    },
    { returnDocument: "after" },
  );
  const t3 = Date.now();
  console.log(
    `[applyC4Move timing] touchPresence=${t1 - t0}ms resolvePresence=${t2 - t1}ms findOneAndUpdate=${t3 - t2}ms total=${t3 - t0}ms`,
  );
  if (!updated) return { ok: false, reason: "conflict" };

  if (nextStatus === "won" || nextStatus === "draw") {
    await creditC4Result(updated);
  }

  return { ok: true };
}
