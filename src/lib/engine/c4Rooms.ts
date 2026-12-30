import type { WebSocket } from "ws";
import { c4GamesCol } from "@/lib/db/collections";
import { dropPiece, findWinningLine, isBoardFull } from "@/lib/rules/connect4";
import { GARAM_CONFIG } from "@/lib/config";
import { creditC4Result } from "./connect4";
import type { C4Cell, C4GameDoc, C4Status } from "@/types/domain";

/**
 * Connect 4's live match state now lives here, in server memory, not in
 * MongoDB on every move. A move is validated and applied in memory and
 * broadcast to both players immediately; MongoDB only gets written to after
 * the fact, through an ordered per-room save queue, as a durability record --
 * never on the critical path a player actually waits on. This removes the
 * sequential DB round-trips (touchPresence + resolvePresence +
 * findOneAndUpdate) that used to run on every single move, each paying a full
 * network round-trip to Atlas.
 *
 * GARAM and Jodi are unaffected -- they're untouched, still DB-backed with
 * Change Stream push (see server.ts).
 */

interface RoomPlayer {
  userId: string;
  nickname: string;
  slot: 1 | 2;
  socket: WebSocket | null;
  disconnectedAt: number | null;
  disconnectTimer: ReturnType<typeof setTimeout> | null;
}

export interface C4RoomState {
  gameId: string;
  area: string;
  status: C4Status;
  board: C4Cell[][];
  turnSlot: 1 | 2;
  winnerSlot: 1 | 2 | null;
  lastMove: { row: number; col: number } | null;
  winningLine: Array<{ row: number; col: number }> | null;
  version: number;
  players: RoomPlayer[];
  seenMoveIds: Set<string>;
  /** Chained so moves (and forfeits) that touch this room's state apply one at a time, in order, even if two arrive in the same tick. */
  mutex: Promise<unknown>;
  /** Chained so persistence to Mongo always lands in version order, never out of order or concurrently. */
  saveChain: Promise<void>;
}

export interface C4RoomView {
  type: "state";
  gameId: string;
  area: string;
  status: C4Status;
  board: C4Cell[][];
  turnSlot: 1 | 2;
  winnerSlot: 1 | 2 | null;
  yourSlot: 1 | 2 | null;
  players: Array<{ slot: 1 | 2; nickname: string; online: boolean; disconnectedForMs: number | null }>;
  lastMove: { row: number; col: number } | null;
  winningLine: Array<{ row: number; col: number }> | null;
  disconnectGraceMs: number;
  version: number;
  /** Debug-panel timing only (?debug=1): how long this broadcast took to build+send, server-side. */
  serverMs: number;
  /** Debug-panel timing only: this server's own clock at the moment it sent this message, so a client with its own ping-derived clock offset can measure true cross-device transit time. */
  broadcastAt: number;
}

export type C4MoveResult =
  | { ok: true; room: C4RoomState }
  | { ok: false; reason: "not_found" | "not_a_player" | "not_active" | "not_your_turn" | "column_full" };

export type C4JoinResult = { ok: true; room: C4RoomState; slot: 1 | 2 } | { ok: false };

const SAVE_RETRY_DELAYS_MS = [250, 1000, 3000, 8000];

// Kept on globalThis, not a plain module-level variable: Next's bundler gives
// route handlers their own copy of this module's webpack instance, separate
// from the one `tsx` loads directly for server.ts. Two separate `Map`
// instances would mean the WebSocket path and the HTTP-fallback path could
// each think they're the only writer -- globalThis is the one thing actually
// shared by every module system in this single Node process.
function registry(): Map<string, C4RoomState> {
  const g = globalThis as unknown as { __garamC4Rooms?: Map<string, C4RoomState> };
  if (!g.__garamC4Rooms) g.__garamC4Rooms = new Map();
  return g.__garamC4Rooms;
}

/** Logged once per process from both entry points during verification, to prove they share one registry. */
export function registryInstanceId(): string {
  const g = globalThis as unknown as { __garamC4RoomsId?: string };
  if (!g.__garamC4RoomsId) g.__garamC4RoomsId = Math.random().toString(36).slice(2);
  return g.__garamC4RoomsId;
}

const loading = new Map<string, Promise<C4RoomState | null>>();

function docToRoom(doc: C4GameDoc): C4RoomState {
  return {
    gameId: doc._id,
    area: doc.area,
    status: doc.status,
    board: doc.board,
    turnSlot: doc.turnSlot,
    winnerSlot: doc.winnerSlot,
    lastMove: doc.lastMove,
    winningLine: doc.winningLine,
    version: doc.version,
    players: doc.players.map((p, i) => ({
      userId: p.userId,
      nickname: p.nickname,
      slot: (i + 1) as 1 | 2,
      socket: null,
      disconnectedAt: null,
      disconnectTimer: null,
    })),
    seenMoveIds: new Set(),
    mutex: Promise.resolve(),
    saveChain: Promise.resolve(),
  };
}

async function loadRoomFromDb(gameId: string): Promise<C4RoomState | null> {
  const games = await c4GamesCol();
  const doc = await games.findOne({ _id: gameId });
  if (!doc) return null;
  return docToRoom(doc);
}

let loggedRegistryAccess = false;

export async function getOrLoadRoom(gameId: string): Promise<C4RoomState | null> {
  if (!loggedRegistryAccess) {
    loggedRegistryAccess = true;
    console.log(`[c4Rooms] registry instance ${registryInstanceId()} (first access via getOrLoadRoom)`);
  }
  const reg = registry();
  const existing = reg.get(gameId);
  if (existing) return existing;

  let promise = loading.get(gameId);
  if (!promise) {
    promise = loadRoomFromDb(gameId).then((room) => {
      loading.delete(gameId);
      if (room && !reg.has(gameId)) reg.set(gameId, room);
      return reg.get(gameId) ?? null;
    });
    loading.set(gameId, promise);
  }
  return promise;
}

/**
 * Called right after a second player's atomic DB join (findOrJoinC4Game) --
 * if player 1 is already connected (room exists in memory, still "waiting"),
 * refresh it from the just-written doc and push the update immediately, so
 * they see "opponent joined" live instead of waiting on their fallback poll.
 */
export async function syncRoomAfterJoin(gameId: string): Promise<void> {
  const reg = registry();
  const existing = reg.get(gameId);
  if (!existing) return; // no one connected yet -- the next connect will load it fresh anyway

  const games = await c4GamesCol();
  const doc = await games.findOne({ _id: gameId });
  if (!doc) return;

  existing.area = doc.area;
  existing.status = doc.status;
  existing.board = doc.board;
  existing.turnSlot = doc.turnSlot;
  existing.winnerSlot = doc.winnerSlot;
  existing.lastMove = doc.lastMove;
  existing.winningLine = doc.winningLine;
  existing.version = doc.version;

  for (const p of doc.players) {
    if (!existing.players.some((ep) => ep.userId === p.userId)) {
      existing.players.push({
        userId: p.userId,
        nickname: p.nickname,
        slot: (existing.players.length + 1) as 1 | 2,
        socket: null,
        disconnectedAt: null,
        disconnectTimer: null,
      });
    }
  }

  broadcastRoom(existing);
}

function snapshotFor(room: C4RoomState) {
  return {
    board: room.board,
    turnSlot: room.turnSlot,
    status: room.status,
    winnerSlot: room.winnerSlot,
    lastMove: room.lastMove,
    winningLine: room.winningLine,
    version: room.version,
  };
}

async function persistWithRetry(
  gameId: string,
  snapshot: ReturnType<typeof snapshotFor>,
  attempt = 0,
): Promise<void> {
  try {
    const games = await c4GamesCol();
    if (snapshot.status === "won" || snapshot.status === "draw" || snapshot.status === "abandoned") {
      // Filtered on "not already terminal in the DB" so crediting happens
      // exactly once even if this save is retried after a partial failure,
      // or the process restarts mid-save -- same atomic-transition pattern
      // as every other state change in this app (see CLAUDE.md's
      // "Technical invariants").
      const updated = await games.findOneAndUpdate(
        { _id: gameId, status: { $nin: ["won", "draw", "abandoned"] } },
        { $set: { ...snapshot, updatedAt: new Date() } },
        { returnDocument: "after" },
      );
      if (updated) {
        await creditC4Result(updated);
      } else {
        await games.updateOne({ _id: gameId }, { $set: { ...snapshot, updatedAt: new Date() } });
      }
    } else {
      await games.updateOne({ _id: gameId }, { $set: { ...snapshot, updatedAt: new Date() } });
    }
  } catch (err) {
    if (attempt < SAVE_RETRY_DELAYS_MS.length) {
      await new Promise((resolve) => setTimeout(resolve, SAVE_RETRY_DELAYS_MS[attempt]));
      return persistWithRetry(gameId, snapshot, attempt + 1);
    }
    console.error(`[c4Rooms] save permanently failed for game ${gameId} version ${snapshot.version}`, err);
  }
}

function queueSave(room: C4RoomState): void {
  const snapshot = snapshotFor(room);
  room.saveChain = room.saveChain.then(() => persistWithRetry(room.gameId, snapshot));
}

/** Everyone connected to a room gets their own view (yourSlot differs), sent right after any state change. */
const TERMINAL_STATUSES: C4Status[] = ["won", "draw", "abandoned"];
const EVICT_AFTER_MS = 60_000;

export function broadcastRoom(room: C4RoomState): void {
  const t0 = Date.now();
  for (const player of room.players) {
    const socket = player.socket;
    if (!socket || socket.readyState !== socket.OPEN) continue;
    const view = buildView(room, player.userId, t0);
    socket.send(JSON.stringify(view));
  }

  // A finished match has nothing left to mutate -- free it from memory once
  // both players have had a chance to see the final state (a late reconnect
  // after that just reloads the (by-then-saved) terminal doc from Mongo).
  if (TERMINAL_STATUSES.includes(room.status)) {
    setTimeout(() => {
      const current = registry().get(room.gameId);
      if (current === room && TERMINAL_STATUSES.includes(current.status)) {
        registry().delete(room.gameId);
      }
    }, EVICT_AFTER_MS);
  }
}

function buildView(room: C4RoomState, userId: string | null, startedAt: number): C4RoomView {
  const yourSlot = userId ? (room.players.find((p) => p.userId === userId)?.slot ?? null) : null;
  return {
    type: "state",
    gameId: room.gameId,
    area: room.area,
    status: room.status,
    board: room.board,
    turnSlot: room.turnSlot,
    winnerSlot: room.winnerSlot,
    yourSlot,
    players: room.players.map((p) => ({
      slot: p.slot,
      nickname: p.nickname,
      online: p.socket !== null && p.socket.readyState === p.socket.OPEN,
      disconnectedForMs: p.disconnectedAt ? Date.now() - p.disconnectedAt : null,
    })),
    lastMove: room.lastMove,
    winningLine: room.status === "won" ? room.winningLine : null,
    disconnectGraceMs: GARAM_CONFIG.c4Presence.disconnectGraceMs,
    version: room.version,
    serverMs: Date.now() - startedAt,
    broadcastAt: Date.now(),
  };
}

/** The single source of truth for "your own view right now" -- used for the initial state on connect and the HTTP GET fallback. */
export async function getRoomView(gameId: string, userId: string | null): Promise<C4RoomView | null> {
  const room = await getOrLoadRoom(gameId);
  if (!room) return null;
  const t0 = Date.now();
  return buildView(room, userId, t0);
}

async function doSubmitMove(room: C4RoomState, opts: { userId: string; col: number; moveId: string }): Promise<C4MoveResult> {
  if (room.seenMoveIds.has(opts.moveId)) {
    return { ok: true, room }; // already applied -- an HTTP-fallback retry or a duplicate WS send
  }

  const player = room.players.find((p) => p.userId === opts.userId);
  if (!player) return { ok: false, reason: "not_a_player" };
  if (room.status !== "active") return { ok: false, reason: "not_active" };
  if (room.turnSlot !== player.slot) return { ok: false, reason: "not_your_turn" };

  const dropped = dropPiece(room.board, opts.col, player.slot);
  if (!dropped) return { ok: false, reason: "column_full" };

  const winningLine = findWinningLine(dropped.board, dropped.row, opts.col, player.slot);
  const nextStatus: C4Status = winningLine ? "won" : isBoardFull(dropped.board) ? "draw" : "active";
  const otherSlot: 1 | 2 = player.slot === 1 ? 2 : 1;

  room.board = dropped.board;
  room.turnSlot = otherSlot;
  room.status = nextStatus;
  room.winnerSlot = winningLine ? player.slot : null;
  room.lastMove = { row: dropped.row, col: opts.col };
  room.winningLine = winningLine;
  room.version += 1;
  room.seenMoveIds.add(opts.moveId);
  if (room.seenMoveIds.size > 64) {
    // Bounded -- only recent moveIds are ever worth deduping against (a retry
    // lands within seconds); an unbounded set would leak memory over a long match.
    const [oldest] = room.seenMoveIds;
    room.seenMoveIds.delete(oldest);
  }

  broadcastRoom(room);
  queueSave(room);

  return { ok: true, room };
}

/**
 * Validates and applies a move, in memory, then broadcasts and queues the
 * save. `room.mutex` makes this strictly one-at-a-time per room regardless
 * of whether the caller is the WebSocket handler or the HTTP fallback route
 * -- the two never both get to mutate the same room concurrently.
 */
export async function submitMove(gameId: string, opts: { userId: string; col: number; moveId: string }): Promise<C4MoveResult> {
  const room = await getOrLoadRoom(gameId);
  if (!room) return { ok: false, reason: "not_found" };

  const task = room.mutex.then(() => doSubmitMove(room, opts));
  room.mutex = task.then(
    () => undefined,
    () => undefined,
  );
  return task;
}

export type C4EndResult = { ok: true } | { ok: false; reason: "not_found" | "not_a_player" };

/** "End game" -- a deliberate leave, immediate forfeit, no grace period (unlike a dropped connection). */
export async function endRoomGame(gameId: string, userId: string): Promise<C4EndResult> {
  const room = await getOrLoadRoom(gameId);
  if (!room) return { ok: false, reason: "not_found" };

  const task = room.mutex.then(async () => {
    const player = room.players.find((p) => p.userId === userId);
    if (!player) return { ok: false as const, reason: "not_a_player" as const };

    if (room.status === "waiting") {
      // Nobody to forfeit to -- just cancel the lobby and drop it, no versioned save needed.
      registry().delete(gameId);
      const games = await c4GamesCol();
      await games.deleteOne({ _id: gameId, status: "waiting" });
      return { ok: true as const };
    }

    if (room.status === "active") {
      const otherSlot: 1 | 2 = player.slot === 1 ? 2 : 1;
      room.status = "abandoned";
      room.winnerSlot = otherSlot;
      room.version += 1;
      broadcastRoom(room);
      queueSave(room);
    }

    return { ok: true as const };
  });
  room.mutex = task.then(
    () => undefined,
    () => undefined,
  );
  return task;
}

async function forfeitByDisconnect(room: C4RoomState, userId: string): Promise<void> {
  const task = room.mutex.then(() => {
    if (room.status !== "active") return;
    const player = room.players.find((p) => p.userId === userId);
    if (!player || player.socket) return; // reconnected before the grace period ran out

    const otherSlot: 1 | 2 = player.slot === 1 ? 2 : 1;
    room.status = "abandoned";
    room.winnerSlot = otherSlot;
    room.version += 1;
    broadcastRoom(room);
    queueSave(room);
  });
  room.mutex = task.then(
    () => undefined,
    () => undefined,
  );
  await task;
}

/** Called on WS connect (and HTTP requests from a signed-in player) -- verifies membership and attaches the socket. */
export async function attachSocket(gameId: string, userId: string, socket: WebSocket): Promise<C4JoinResult> {
  const room = await getOrLoadRoom(gameId);
  if (!room) return { ok: false };
  const player = room.players.find((p) => p.userId === userId);
  if (!player) return { ok: false };

  if (player.socket && player.socket !== socket && player.socket.readyState === player.socket.OPEN) {
    player.socket.close(4000, "replaced_by_new_connection");
  }
  if (player.disconnectTimer) {
    clearTimeout(player.disconnectTimer);
    player.disconnectTimer = null;
  }
  player.disconnectedAt = null;
  player.socket = socket;

  // Lets the opponent's "online" dot flip back immediately, not just whenever
  // the next move happens to trigger a broadcast -- this call's own state
  // also doubles as this socket's "initial state on connect" send.
  broadcastRoom(room);

  return { ok: true, room, slot: player.slot };
}

/** Called on WS close -- starts the reconnect-grace timer; a reconnect before it fires cancels it. */
export function detachSocket(gameId: string, userId: string, socket: WebSocket): void {
  const room = registry().get(gameId);
  if (!room) return;
  const player = room.players.find((p) => p.userId === userId);
  if (!player || player.socket !== socket) return; // a newer socket already replaced this one

  player.socket = null;
  player.disconnectedAt = Date.now();
  player.disconnectTimer = setTimeout(() => {
    void forfeitByDisconnect(room, userId);
  }, GARAM_CONFIG.c4Presence.disconnectGraceMs);

  // So the opponent's "Opponent disconnected -- match ends in Ns" countdown
  // starts right away instead of waiting for the next move to broadcast.
  broadcastRoom(room);
}

/** Account deletion: forfeit/cancel any room this account is currently live in. */
export async function removeUserFromRooms(userId: string): Promise<void> {
  for (const room of registry().values()) {
    if (room.players.some((p) => p.userId === userId)) {
      await endRoomGame(room.gameId, userId);
    }
  }
}

/** SIGTERM: wait for every room's pending saves to actually land before the process exits. */
export async function flushAllRooms(): Promise<void> {
  await Promise.all([...registry().values()].map((room) => room.saveChain));
}
