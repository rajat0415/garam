import { c4GamesCol } from "@/lib/db/collections";
import { newId } from "@/lib/auth/ids";
import { normalizeAreaKey } from "@/lib/rules/area";
import { normalizeNicknameKey } from "@/lib/rules/nickname";
import { checkWinner, dropPiece, emptyBoard, isBoardFull } from "@/lib/rules/connect4";
import type { C4Cell, C4GameDoc, C4Status } from "@/types/domain";

const ACTIVE_STATUSES: C4Status[] = ["waiting", "active"];

/**
 * Matches a player into a Connect 4 game for their area: resumes a game
 * they're already in, joins someone else's single-player waiting game, or
 * starts a new waiting one. The join step is one atomic findOneAndUpdate
 * filtered on `status: "waiting"`, "not already a player here", and "no
 * nickname clash with the existing player" (case-insensitive) -- the same
 * race-safety pattern as every other shared-state transition in this app --
 * so two people can't both become "player 2" of the same game, and a name
 * clash just falls through to starting a fresh waiting game instead.
 */
export async function findOrJoinC4Game(opts: { area: string; nickname: string; userId: string }): Promise<{ gameId: string }> {
  const games = await c4GamesCol();
  const areaKey = normalizeAreaKey(opts.area);
  const nicknameKey = normalizeNicknameKey(opts.nickname);
  const now = new Date();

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
      "players.nicknameKey": { $ne: nicknameKey },
    },
    {
      $push: { players: { userId: opts.userId, nickname: opts.nickname, nicknameKey } },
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
    players: [{ userId: opts.userId, nickname: opts.nickname, nicknameKey }],
    turnSlot: 1,
    winnerSlot: null,
    version: 0,
    createdAt: now,
    updatedAt: now,
  });
  return { gameId };
}

export interface C4View {
  gameId: string;
  area: string;
  status: C4GameDoc["status"];
  board: C4Cell[][];
  turnSlot: 1 | 2;
  winnerSlot: 1 | 2 | null;
  yourSlot: 1 | 2 | null;
  players: Array<{ slot: 1 | 2; nickname: string }>;
}

export async function getC4View(gameId: string, userId: string | null): Promise<C4View | null> {
  const games = await c4GamesCol();
  const game = await games.findOne({ _id: gameId });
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
    players: game.players.map((p, i) => ({ slot: (i + 1) as 1 | 2, nickname: p.nickname })),
  };
}

export type C4MoveResult =
  | { ok: true }
  | { ok: false; reason: "not_found" | "not_a_player" | "not_active" | "not_your_turn" | "column_full" | "conflict" };

export async function applyC4Move(opts: { gameId: string; userId: string; col: number }): Promise<C4MoveResult> {
  const games = await c4GamesCol();
  const game = await games.findOne({ _id: opts.gameId });
  if (!game) return { ok: false, reason: "not_found" };

  const slotIndex = game.players.findIndex((p) => p.userId === opts.userId);
  if (slotIndex === -1) return { ok: false, reason: "not_a_player" };
  const mySlot = (slotIndex + 1) as 1 | 2;

  if (game.status !== "active") return { ok: false, reason: "not_active" };
  if (game.turnSlot !== mySlot) return { ok: false, reason: "not_your_turn" };

  const dropped = dropPiece(game.board, opts.col, mySlot);
  if (!dropped) return { ok: false, reason: "column_full" };

  const won = checkWinner(dropped.board, dropped.row, opts.col, mySlot);
  const nextStatus = won ? "won" : isBoardFull(dropped.board) ? "draw" : "active";
  const otherSlot: 1 | 2 = mySlot === 1 ? 2 : 1;

  const updated = await games.findOneAndUpdate(
    { _id: opts.gameId, version: game.version, status: "active" },
    {
      $set: {
        board: dropped.board,
        turnSlot: otherSlot,
        status: nextStatus,
        winnerSlot: won ? mySlot : null,
        version: game.version + 1,
        updatedAt: new Date(),
      },
    },
    { returnDocument: "after" },
  );
  if (!updated) return { ok: false, reason: "conflict" };

  return { ok: true };
}
