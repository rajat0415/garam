import type { WebSocket } from "ws";
import { jodiGamesCol } from "@/lib/db/collections";
import { JODI_PAIRS, flipJodiCard, isJodiMatchOver, jodiOutcome, jodiTurnTimeoutWinner, resolveJodiMismatch, type JodiCoreState } from "@/lib/rules/jodi";
import { chooseJodiBotFlip, botWitnessCard, createJodiBotMemory } from "@/lib/rules/jodiBot";
import { GARAM_CONFIG } from "@/lib/config";
import { creditJodiResult } from "./jodi";
import { createRegistry, registryInstanceIdFor, saveWithRetry, chainMutex } from "./liveRoomShared";
import type { JodiBotDifficulty, JodiBotMemory, JodiFlipOutcome, JodiGameDoc, JodiStatus } from "@/types/domain";

/**
 * Jodi's live match state now lives here, in server memory, mirroring
 * Connect4's c4Rooms.ts design exactly (registry-on-globalThis, mutex, save
 * queue with retry, version-gated client state): a flip is validated and
 * applied in memory and broadcast to both players immediately; MongoDB only
 * gets written to after the fact, as a durability record, never on the
 * critical path a player actually waits on.
 *
 * Differences from Connect4, all by explicit spec:
 *  - A flip's two-step shape (first card, then second) is broadcast after
 *    each step, not just once the pair resolves.
 *  - A mismatch doesn't resolve immediately -- it schedules a real
 *    setTimeout (not a lazy "resolve on next read", since there's no poll
 *    driving reads anymore) that flips the pair back and passes the turn
 *    ~1.2s later. If the process restarts mid-wait, the room finishes that
 *    resolution the moment it's loaded back from Mongo, so a match can never
 *    get stuck.
 *  - Jodi's own 24h "stuck turn" rule is scheduled the same way (a real
 *    timer, recomputed/rescheduled from `turnStartedAt` on every load).
 *  - Disconnecting never forfeits a Jodi match (only the 24h rule does) --
 *    so there's no disconnect-grace timer here, unlike Connect4's.
 *  - A `vsComputer` room drives its own bot moves on a short, randomized
 *    delay, paused whenever the human isn't currently connected.
 *  - The board is a server-only secret; every broadcast/view masks every
 *    index that isn't currently revealed or face-up, exactly like the old
 *    DB-backed getJodiView did -- see buildView below.
 */

interface JodiRoomPlayer {
  userId: string;
  nickname: string;
  nicknameKey: string;
  slot: 1 | 2;
  isBot: boolean;
  socket: WebSocket | null;
  /** How many flipLog entries this player has been shown -- gates their next flip (see doFlip's "pending_replay"). */
  seenFlipCount: number;
}

interface JodiFlipLogRoomEntry {
  index: number;
  slot: 1 | 2;
  outcome: JodiFlipOutcome;
  at: number;
}

export interface JodiRoomState {
  gameId: string;
  status: JodiStatus;
  vsComputer: boolean;
  botDifficulty: JodiBotDifficulty | null;
  botMemory: JodiBotMemory | null;
  /** 48 symbol ids, two of each -- server-only secret, never sent whole to a client. */
  board: string[];
  revealed: boolean[];
  revealedBy: Array<1 | 2 | null>;
  open: number[];
  /** Epoch ms at which a pending mismatch auto-resolves; null when nothing is pending. */
  pendingMismatchAt: number | null;
  scores: [number, number];
  turnSlot: 1 | 2;
  pairsFound: number;
  winnerSlot: 1 | 2 | null;
  startedBySlot: 1 | 2;
  /** Epoch ms the current turn began -- drives the 24h stuck-turn rule (human-vs-human only). */
  turnStartedAt: number;
  flipLog: JodiFlipLogRoomEntry[];
  version: number;
  players: JodiRoomPlayer[];
  seenMoveIds: Set<string>;
  mutex: Promise<unknown>;
  saveChain: Promise<void>;
  mismatchTimer: ReturnType<typeof setTimeout> | null;
  turnDeadlineTimer: ReturnType<typeof setTimeout> | null;
  botTimer: ReturnType<typeof setTimeout> | null;
}

export interface JodiReplayViewEntry {
  index: number;
  slot: 1 | 2;
  outcome: JodiFlipOutcome;
  /** Safe even for a now-face-down (mismatched) card -- by the time a player is shown this, the flip already happened live in front of them had they been online. */
  symbol: string;
}

export interface JodiRoomView {
  type: "state";
  gameId: string;
  status: JodiStatus;
  vsComputer: boolean;
  /** Fairness-safe: null for any card nobody has flipped yet, and for a since-hidden mismatched pair. */
  board: Array<string | null>;
  revealedBy: Array<1 | 2 | null>;
  open: number[];
  turnSlot: 1 | 2;
  yourSlot: 1 | 2 | null;
  winnerSlot: 1 | 2 | null;
  scores: [number, number];
  pairsFound: number;
  pairsLeft: number;
  players: Array<{ slot: 1 | 2; nickname: string; online: boolean; isBot: boolean }>;
  /** Every flip this player hasn't been shown yet, in order -- only populated for whichever player the view is built for. */
  pendingReplay: JodiReplayViewEntry[];
  /** This player's own current seenFlipCount, so the client can compute an absolute replay-ack position as it plays back pendingReplay -- null for a spectator. */
  yourSeenFlipCount: number | null;
  mismatchResolvesInMs: number | null;
  turnDeadlineMs: number | null;
  version: number;
  /** Debug-panel timing only (?debug=1): how long this broadcast took to build+send, server-side. */
  serverMs: number;
  /** Debug-panel timing only: this server's own clock at the moment it sent this message. */
  broadcastAt: number;
}

export type JodiFlipRejectReason =
  | "not_found"
  | "not_a_player"
  | "not_active"
  | "not_your_turn"
  | "pending_mismatch"
  | "pending_replay"
  | "stale_version"
  | "invalid_flip";

export type JodiFlipResult = { ok: true; room: JodiRoomState } | { ok: false; reason: JodiFlipRejectReason };
export type JodiJoinResult = { ok: true; room: JodiRoomState; slot: 1 | 2 } | { ok: false };

function registry(): Map<string, JodiRoomState> {
  return createRegistry<JodiRoomState>("__garamJodiRooms");
}

export function registryInstanceId(): string {
  return registryInstanceIdFor("__garamJodiRooms");
}

const loading = new Map<string, Promise<JodiRoomState | null>>();

function coreStateFrom(room: JodiRoomState): JodiCoreState {
  return {
    board: room.board,
    revealed: room.revealed,
    revealedBy: room.revealedBy,
    open: room.open,
    pendingMismatchAt: room.pendingMismatchAt,
    scores: room.scores,
    turnSlot: room.turnSlot,
    pairsFound: room.pairsFound,
  };
}

function docToRoom(doc: JodiGameDoc): JodiRoomState {
  return {
    gameId: doc._id,
    status: doc.status,
    vsComputer: doc.vsComputer,
    botDifficulty: doc.botDifficulty,
    botMemory: doc.botMemory,
    board: doc.board,
    revealed: doc.revealed,
    revealedBy: doc.revealedBy,
    open: doc.open,
    pendingMismatchAt: doc.pendingMismatchAt ? doc.pendingMismatchAt.getTime() : null,
    scores: doc.scores,
    turnSlot: doc.turnSlot,
    pairsFound: doc.pairsFound,
    winnerSlot: doc.winnerSlot,
    startedBySlot: doc.startedBySlot,
    turnStartedAt: doc.turnStartedAt.getTime(),
    flipLog: doc.flipLog.map((e) => ({ index: e.index, slot: e.slot, outcome: e.outcome, at: e.at.getTime() })),
    version: doc.version,
    players: doc.players.map((p, i) => ({
      userId: p.userId,
      nickname: p.nickname,
      nicknameKey: p.nicknameKey,
      slot: (i + 1) as 1 | 2,
      isBot: p.isBot,
      socket: null,
      seenFlipCount: p.seenFlipCount,
    })),
    seenMoveIds: new Set(),
    mutex: Promise.resolve(),
    saveChain: Promise.resolve(),
    mismatchTimer: null,
    turnDeadlineTimer: null,
    botTimer: null,
  };
}

async function loadRoomFromDb(gameId: string): Promise<JodiRoomState | null> {
  const games = await jodiGamesCol();
  const doc = await games.findOne({ _id: gameId });
  if (!doc) return null;
  return docToRoom(doc);
}

let loggedRegistryAccess = false;

export async function getOrLoadRoom(gameId: string): Promise<JodiRoomState | null> {
  if (!loggedRegistryAccess) {
    loggedRegistryAccess = true;
    console.log(`[jodiRooms] registry instance ${registryInstanceId()} (first access via getOrLoadRoom)`);
  }
  const reg = registry();
  const existing = reg.get(gameId);
  if (existing) return existing;

  let promise = loading.get(gameId);
  if (!promise) {
    promise = loadRoomFromDb(gameId).then((room) => {
      loading.delete(gameId);
      if (room && !reg.has(gameId)) {
        reg.set(gameId, room);
        // A mismatch or a stuck turn may have lapsed entirely while nobody
        // was connected (including across a server restart) -- finish it
        // right now, before anyone sees this room, so a match can never get
        // stuck. Also (re)schedules the real timers for whatever's left.
        finishOverdueOnLoad(room);
      }
      return reg.get(gameId) ?? null;
    });
    loading.set(gameId, promise);
  }
  return promise;
}

function finishOverdueOnLoad(room: JodiRoomState): void {
  const now = Date.now();
  if (room.status === "active" && room.pendingMismatchAt !== null && now >= room.pendingMismatchAt) {
    applyMismatchResolution(room, now);
  }
  if (room.status === "active" && !room.vsComputer && room.pendingMismatchAt === null) {
    const elapsedMs = now - room.turnStartedAt;
    if (elapsedMs >= GARAM_CONFIG.jodiTurnTimeout.timeoutMs) {
      applyTurnTimeout(room);
    }
  }
  scheduleMismatchTimer(room);
  scheduleTurnDeadlineTimer(room);
  queueSave(room); // persists anything finishOverdueOnLoad changed above
  scheduleBotMoveIfNeeded(room);
}

/**
 * Called right after a second human joins someone's single-player waiting
 * game (findOrJoinJodiGame) -- if player 1 is already connected (room exists
 * in memory, still "waiting"), refresh it from the just-written doc and push
 * the update immediately, so they see "opponent joined" live instead of
 * waiting on their fallback poll. Mirrors c4Rooms.ts's syncRoomAfterJoin.
 */
export async function syncRoomAfterJoin(gameId: string): Promise<void> {
  const reg = registry();
  const existing = reg.get(gameId);
  if (!existing) return;

  const games = await jodiGamesCol();
  const doc = await games.findOne({ _id: gameId });
  if (!doc) return;

  existing.status = doc.status;
  existing.turnSlot = doc.turnSlot;
  existing.startedBySlot = doc.startedBySlot;
  existing.turnStartedAt = doc.turnStartedAt.getTime();
  existing.version = doc.version;

  for (const p of doc.players) {
    if (!existing.players.some((ep) => ep.userId === p.userId)) {
      existing.players.push({
        userId: p.userId,
        nickname: p.nickname,
        nicknameKey: p.nicknameKey,
        slot: (existing.players.length + 1) as 1 | 2,
        isBot: p.isBot,
        socket: null,
        seenFlipCount: p.seenFlipCount,
      });
    }
  }

  scheduleTurnDeadlineTimer(existing);
  broadcastRoom(existing);
}

function snapshotFor(room: JodiRoomState) {
  return {
    status: room.status,
    board: room.board,
    revealed: room.revealed,
    revealedBy: room.revealedBy,
    open: room.open,
    pendingMismatchAt: room.pendingMismatchAt === null ? null : new Date(room.pendingMismatchAt),
    scores: room.scores,
    turnSlot: room.turnSlot,
    pairsFound: room.pairsFound,
    winnerSlot: room.winnerSlot,
    startedBySlot: room.startedBySlot,
    turnStartedAt: new Date(room.turnStartedAt),
    flipLog: room.flipLog.map((e) => ({ index: e.index, slot: e.slot, outcome: e.outcome, at: new Date(e.at) })),
    botMemory: room.botMemory,
    players: room.players.map((p) => ({
      userId: p.userId,
      nickname: p.nickname,
      nicknameKey: p.nicknameKey,
      lastSeenAt: p.isBot ? new Date() : p.socket ? new Date() : null,
      disconnectedSince: null,
      isBot: p.isBot,
      seenFlipCount: p.seenFlipCount,
    })),
    version: room.version,
  };
}

async function persistOnce(gameId: string, snapshot: ReturnType<typeof snapshotFor>): Promise<void> {
  const games = await jodiGamesCol();
  if (snapshot.status === "won" || snapshot.status === "draw" || snapshot.status === "abandoned") {
    // Filtered on "not already terminal in the DB" so crediting happens
    // exactly once even if this save is retried after a partial failure, or
    // the process restarts mid-save -- same atomic-transition pattern as
    // every other state change in this app.
    const updated = await games.findOneAndUpdate(
      { _id: gameId, status: { $nin: ["won", "draw", "abandoned"] } },
      { $set: { ...snapshot, updatedAt: new Date() } },
      { returnDocument: "after" },
    );
    if (updated) {
      await creditJodiResult(updated);
    } else {
      await games.updateOne({ _id: gameId }, { $set: { ...snapshot, updatedAt: new Date() } });
    }
  } else {
    await games.updateOne({ _id: gameId }, { $set: { ...snapshot, updatedAt: new Date() } });
  }
}

/**
 * If saves pile up (a slow/failing DB), only the newest snapshot is ever
 * actually written -- but the flip log itself is never dropped, because it
 * lives on the in-memory room (appended to synchronously, in doFlip) and
 * every snapshot always carries the room's full, current flipLog. A
 * "coalesced" save still persists every flip that happened before it.
 */
function queueSave(room: JodiRoomState): void {
  const snapshot = snapshotFor(room);
  room.saveChain = room.saveChain.then(() =>
    saveWithRetry(
      () => persistOnce(room.gameId, snapshot),
      (err) => console.error(`[jodiRooms] save permanently failed for game ${room.gameId} version ${snapshot.version}`, err),
    ),
  );
}

const TERMINAL_STATUSES: JodiStatus[] = ["won", "draw", "abandoned"];
const EVICT_AFTER_MS = 60_000;

export function broadcastRoom(room: JodiRoomState): void {
  const t0 = Date.now();
  for (const player of room.players) {
    const socket = player.socket;
    if (!socket || socket.readyState !== socket.OPEN) continue;
    const view = buildView(room, player.userId, t0);
    socket.send(JSON.stringify(view));
  }

  if (TERMINAL_STATUSES.includes(room.status)) {
    clearAllTimers(room);
    setTimeout(() => {
      const current = registry().get(room.gameId);
      if (current === room && TERMINAL_STATUSES.includes(current.status)) {
        registry().delete(room.gameId);
      }
    }, EVICT_AFTER_MS);
  }
}

function buildView(room: JodiRoomState, userId: string | null, startedAt: number): JodiRoomView {
  const me = userId ? room.players.find((p) => p.userId === userId) : undefined;
  const yourSlot = me ? me.slot : null;

  // Fairness-safe: only a currently revealed (matched) or currently open
  // (face-up this turn) index ever gets its symbol sent -- never the whole
  // secret board, and never a since-hidden mismatched pair.
  const board: Array<string | null> = room.board.map((symbol, i) => (room.revealed[i] || room.open.includes(i) ? symbol : null));

  const pendingReplay: JodiReplayViewEntry[] = me
    ? room.flipLog.slice(me.seenFlipCount).map((e) => ({ index: e.index, slot: e.slot, outcome: e.outcome, symbol: room.board[e.index] }))
    : [];

  return {
    type: "state",
    gameId: room.gameId,
    status: room.status,
    vsComputer: room.vsComputer,
    board,
    revealedBy: room.revealedBy,
    open: room.open,
    turnSlot: room.turnSlot,
    yourSlot,
    winnerSlot: room.winnerSlot,
    scores: room.scores,
    pairsFound: room.pairsFound,
    pairsLeft: JODI_PAIRS - room.pairsFound,
    players: room.players.map((p) => ({
      slot: p.slot,
      nickname: p.nickname,
      online: p.isBot || (p.socket !== null && p.socket.readyState === p.socket.OPEN),
      isBot: p.isBot,
    })),
    pendingReplay,
    yourSeenFlipCount: me ? me.seenFlipCount : null,
    mismatchResolvesInMs: room.pendingMismatchAt ? Math.max(0, room.pendingMismatchAt - Date.now()) : null,
    turnDeadlineMs:
      !room.vsComputer && room.status === "active"
        ? Math.max(0, GARAM_CONFIG.jodiTurnTimeout.timeoutMs - (Date.now() - room.turnStartedAt))
        : null,
    version: room.version,
    serverMs: Date.now() - startedAt,
    broadcastAt: Date.now(),
  };
}

/** The single source of truth for "your own view right now" -- used for the initial state on connect and the HTTP GET fallback. */
export async function getRoomView(gameId: string, userId: string | null): Promise<JodiRoomView | null> {
  const room = await getOrLoadRoom(gameId);
  if (!room) return null;
  const t0 = Date.now();
  return buildView(room, userId, t0);
}

function clearAllTimers(room: JodiRoomState): void {
  if (room.mismatchTimer) {
    clearTimeout(room.mismatchTimer);
    room.mismatchTimer = null;
  }
  if (room.turnDeadlineTimer) {
    clearTimeout(room.turnDeadlineTimer);
    room.turnDeadlineTimer = null;
  }
  if (room.botTimer) {
    clearTimeout(room.botTimer);
    room.botTimer = null;
  }
}

function scheduleMismatchTimer(room: JodiRoomState): void {
  if (room.mismatchTimer) {
    clearTimeout(room.mismatchTimer);
    room.mismatchTimer = null;
  }
  if (room.status !== "active" || room.pendingMismatchAt === null) return;
  const remaining = Math.max(0, room.pendingMismatchAt - Date.now());
  room.mismatchTimer = setTimeout(() => {
    const { next } = chainMutex(room.mutex, async () => {
      applyMismatchResolution(room, Date.now());
    });
    room.mutex = next;
  }, remaining);
}

/** Flips the pending pair back and passes the turn -- called once the ~1.2s window is actually up (live, or caught up on load after a restart). */
function applyMismatchResolution(room: JodiRoomState, now: number): void {
  if (room.status !== "active" || room.pendingMismatchAt === null) return;
  const resolved = resolveJodiMismatch(coreStateFrom(room), now);
  room.open = resolved.open;
  room.pendingMismatchAt = null;
  room.turnSlot = resolved.turnSlot;
  room.turnStartedAt = now;
  room.version += 1;
  scheduleTurnDeadlineTimer(room);
  broadcastRoom(room);
  queueSave(room);
  scheduleBotMoveIfNeeded(room);
}

function scheduleTurnDeadlineTimer(room: JodiRoomState): void {
  if (room.turnDeadlineTimer) {
    clearTimeout(room.turnDeadlineTimer);
    room.turnDeadlineTimer = null;
  }
  if (room.status !== "active" || room.vsComputer) return;
  const remaining = Math.max(0, GARAM_CONFIG.jodiTurnTimeout.timeoutMs - (Date.now() - room.turnStartedAt));
  room.turnDeadlineTimer = setTimeout(() => {
    const { next } = chainMutex(room.mutex, async () => {
      applyTurnTimeout(room);
    });
    room.mutex = next;
  }, remaining);
}

/** Jodi's own abandonment rule: a turn stuck 24h forfeits to the other player, but only once minPairsForForfeit pairs were found -- otherwise the match is simply void. */
function applyTurnTimeout(room: JodiRoomState): void {
  if (room.status !== "active" || room.vsComputer) return;
  const elapsedMs = Date.now() - room.turnStartedAt;
  const { timeoutMs, minPairsForForfeit } = GARAM_CONFIG.jodiTurnTimeout;
  if (elapsedMs < timeoutMs) return;
  const winnerSlot = jodiTurnTimeoutWinner({ turnSlot: room.turnSlot, pairsFound: room.pairsFound, elapsedMs, timeoutMs, minPairsForForfeit });
  room.status = "abandoned";
  room.winnerSlot = winnerSlot;
  room.version += 1;
  broadcastRoom(room);
  queueSave(room);
}

type DoFlipResult = { ok: true; outcome: JodiFlipOutcome } | { ok: false; reason: JodiFlipRejectReason };

function doFlip(room: JodiRoomState, opts: { userId: string; position: number; moveId: string; clientVersion?: number }): DoFlipResult {
  if (room.seenMoveIds.has(opts.moveId)) {
    return { ok: true, outcome: "opened_first" }; // already applied -- a retried/duplicate send, treated as a no-op success
  }

  const player = room.players.find((p) => p.userId === opts.userId);
  if (!player) return { ok: false, reason: "not_a_player" };
  if (room.status !== "active") return { ok: false, reason: "not_active" };
  if (player.seenFlipCount < room.flipLog.length) return { ok: false, reason: "pending_replay" };
  if (room.turnSlot !== player.slot) return { ok: false, reason: "not_your_turn" };
  if (room.pendingMismatchAt !== null) return { ok: false, reason: "pending_mismatch" };
  if (typeof opts.clientVersion === "number" && opts.clientVersion !== room.version) return { ok: false, reason: "stale_version" };

  const now = Date.now();
  const result = flipJodiCard(coreStateFrom(room), opts.position, now);
  if (!result.ok) {
    return { ok: false, reason: result.reason === "pending_mismatch" ? "pending_mismatch" : "invalid_flip" };
  }

  room.seenMoveIds.add(opts.moveId);
  if (room.seenMoveIds.size > 64) {
    const [oldest] = room.seenMoveIds;
    room.seenMoveIds.delete(oldest);
  }

  if (room.vsComputer && room.botMemory) {
    room.botMemory = botWitnessCard(room.botMemory, opts.position, room.board[opts.position]);
  }

  room.flipLog.push({ index: opts.position, slot: player.slot, outcome: result.outcome, at: now });
  // Whoever is actually connected right now has, in effect, just watched
  // this flip happen live (the broadcast below carries it) -- their
  // seenFlipCount advances immediately so they never need a "replay" of a
  // flip they were there for. Only a genuinely disconnected player falls
  // behind, which is exactly what should trigger a replay on reconnect.
  for (const p of room.players) {
    if (p.isBot || p === player || (p.socket && p.socket.readyState === p.socket.OPEN)) {
      p.seenFlipCount = room.flipLog.length;
    }
  }

  room.revealed = result.state.revealed;
  room.revealedBy = result.state.revealedBy;
  room.open = result.state.open;
  room.scores = result.state.scores;
  room.pairsFound = result.state.pairsFound;
  room.turnSlot = result.state.turnSlot;
  room.version += 1;

  if (result.outcome === "opened_second_match" && isJodiMatchOver(result.state)) {
    const outcome = jodiOutcome(result.state);
    room.status = outcome === "draw" ? "draw" : "won";
    room.winnerSlot = outcome === "p1" ? 1 : outcome === "p2" ? 2 : null;
    room.pendingMismatchAt = null;
  } else if (result.outcome === "opened_second_mismatch") {
    room.pendingMismatchAt = now + GARAM_CONFIG.jodiMismatchDelayMs;
  }
  // opened_first, or opened_second_match mid-match: turnSlot/turnStartedAt
  // only actually change once a mismatch resolves or a human's turn ends --
  // a match keeps the same player going, so turnStartedAt is untouched here.

  // Broadcasts the first card as soon as it's flipped, before the second --
  // this fires on every successful flip, not just once a pair resolves.
  broadcastRoom(room);
  queueSave(room);

  if (room.status === "active" && room.pendingMismatchAt !== null) {
    scheduleMismatchTimer(room);
  } else if (room.status !== "active") {
    clearAllTimers(room);
  }

  scheduleBotMoveIfNeeded(room);

  return { ok: true, outcome: result.outcome };
}

export async function submitFlip(
  gameId: string,
  opts: { userId: string; position: number; moveId: string; version?: number },
): Promise<JodiFlipResult> {
  const room = await getOrLoadRoom(gameId);
  if (!room) return { ok: false, reason: "not_found" };

  const { result, next } = chainMutex(room.mutex, async () => {
    const outcome = doFlip(room, { userId: opts.userId, position: opts.position, moveId: opts.moveId, clientVersion: opts.version });
    return outcome.ok ? ({ ok: true, room } as const) : ({ ok: false, reason: outcome.reason } as const);
  });
  room.mutex = next;
  return result;
}

function randomBotDelay(): number {
  const { min, max } = GARAM_CONFIG.jodiBotMoveDelayMs;
  return min + Math.random() * (max - min);
}

/**
 * Keeps the bot playing its own turn(s) on a short, natural-feeling pause,
 * as long as it's actually the bot's turn, nothing's pending, and the human
 * opponent is currently connected -- pauses (clears any scheduled move)
 * the instant the human isn't, and picks back up the moment they reconnect
 * (see attachSocket).
 */
function scheduleBotMoveIfNeeded(room: JodiRoomState): void {
  if (room.botTimer) {
    clearTimeout(room.botTimer);
    room.botTimer = null;
  }
  if (!room.vsComputer || room.status !== "active" || room.pendingMismatchAt !== null) return;
  const botPlayer = room.players.find((p) => p.isBot);
  const humanPlayer = room.players.find((p) => !p.isBot);
  if (!botPlayer || !humanPlayer) return;
  if (room.turnSlot !== botPlayer.slot) return;
  if (!humanPlayer.socket || humanPlayer.socket.readyState !== humanPlayer.socket.OPEN) return; // paused -- human isn't here

  room.botTimer = setTimeout(() => {
    const { next } = chainMutex(room.mutex, async () => {
      runBotMove(room);
    });
    room.mutex = next;
  }, randomBotDelay());
}

function runBotMove(room: JodiRoomState): void {
  if (room.status !== "active" || room.pendingMismatchAt !== null) return;
  const botPlayer = room.players.find((p) => p.isBot);
  if (!botPlayer || room.turnSlot !== botPlayer.slot) return;

  const memory = room.botMemory ?? createJodiBotMemory(room.botDifficulty ?? "medium");
  const position = chooseJodiBotFlip(coreStateFrom(room), memory);
  doFlip(room, { userId: botPlayer.userId, position, moveId: `bot:${room.gameId}:${room.flipLog.length}` });
  // doFlip itself calls scheduleBotMoveIfNeeded again at the end, so the bot
  // naturally keeps going (same-player match, or its second card) without
  // any extra loop here.
}

/** Advances this player's "seen" position to the server's flip log length they've actually finished showing -- see the CLIENT replay contract in CLAUDE.md. Monotonic: never moves backward. */
export async function ackReplay(gameId: string, userId: string, upTo: number): Promise<void> {
  const room = await getOrLoadRoom(gameId);
  if (!room) return;

  const { result, next } = chainMutex(room.mutex, async () => {
    const player = room.players.find((p) => p.userId === userId);
    if (!player) return;
    const clamped = Math.max(player.seenFlipCount, Math.min(upTo, room.flipLog.length));
    if (clamped === player.seenFlipCount) return;
    player.seenFlipCount = clamped;
    queueSave(room);
  });
  room.mutex = next;
  await result;
}

export type JodiEndResult = { ok: true } | { ok: false; reason: "not_found" | "not_a_player" };

/** "End game" -- a deliberate leave, immediate forfeit, no grace period. */
export async function endRoomGame(gameId: string, userId: string): Promise<JodiEndResult> {
  const room = await getOrLoadRoom(gameId);
  if (!room) return { ok: false, reason: "not_found" };

  const { result, next } = chainMutex(room.mutex, async () => {
    const player = room.players.find((p) => p.userId === userId);
    if (!player) return { ok: false as const, reason: "not_a_player" as const };

    if (room.status === "waiting") {
      registry().delete(gameId);
      const games = await jodiGamesCol();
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
  room.mutex = next;
  return result;
}

/** Called on WS connect -- verifies membership and attaches the socket. No forfeit-on-disconnect timer here, unlike Connect4: see CLAUDE.md. */
export async function attachSocket(gameId: string, userId: string, socket: WebSocket): Promise<JodiJoinResult> {
  const room = await getOrLoadRoom(gameId);
  if (!room) return { ok: false };
  const player = room.players.find((p) => p.userId === userId);
  if (!player) return { ok: false };

  if (player.socket && player.socket !== socket && player.socket.readyState === player.socket.OPEN) {
    player.socket.close(4000, "replaced_by_new_connection");
  }
  player.socket = socket;

  // Also doubles as this socket's "initial state on connect" send, and
  // resumes a paused bot the instant the human reconnects.
  broadcastRoom(room);
  scheduleBotMoveIfNeeded(room);

  return { ok: true, room, slot: player.slot };
}

/** Called on WS close. Jodi's away rule: this never forfeits the match (only the 24h stuck-turn rule does) -- it just updates the opponent's "online" dot and pauses a bot match if the human leaves. */
export function detachSocket(gameId: string, userId: string, socket: WebSocket): void {
  const room = registry().get(gameId);
  if (!room) return;
  const player = room.players.find((p) => p.userId === userId);
  if (!player || player.socket !== socket) return; // a newer socket already replaced this one

  player.socket = null;
  broadcastRoom(room);
  if (room.vsComputer) scheduleBotMoveIfNeeded(room); // clears/pauses the bot's scheduled move if it was waiting on this human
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
