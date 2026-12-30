import type { WebSocket } from "ws";
import { paanchGamesCol } from "@/lib/db/collections";
import { isWordGuessed, markGuess, PAANCH_WORD_LENGTH } from "@/lib/rules/paanch";
import { PAANCH_GUESS_WORDS } from "@/lib/words/paanchGuesses";
import { GARAM_CONFIG } from "@/lib/config";
import { creditPaanchResult, pickAndRecordSecretWord } from "./paanch";
import { createRegistry, registryInstanceIdFor, saveWithRetry, chainMutex } from "./liveRoomShared";
import type { PaanchGameDoc, PaanchGuessEntry, PaanchStatus } from "@/types/domain";

/**
 * Paanch's live match state lives here, in server memory, exactly like
 * Connect4's c4Rooms.ts (registry-on-globalThis, mutex, save queue with
 * retry, version-gated client state) -- built directly on
 * liveRoomShared.ts. Differences from Connect4, all by explicit spec:
 *  - No turns: both players guess independently, up to 6 tries each, with no
 *    shared "whose turn" state.
 *  - A short countdown runs before guessing opens (countdownEndsAt); a guess
 *    submitted before it elapses is rejected ("countdown_active").
 *  - "First correct guess wins" is decided inside this room's mutex, so two
 *    near-simultaneous correct guesses are still strictly ordered.
 *  - A player's own guesses are never sent to their opponent -- only marks
 *    and a try-count (see buildView's per-player projection).
 *  - Disconnect/forfeit uses Connect4's timing (a real grace timer), not
 *    Jodi's "only a stuck-turn forfeits" rule -- there's no turn to wait out.
 *  - Rematch needs both players to explicitly accept (rematchReady on each
 *    player), unlike Connect4/Jodi's single-tap rematch.
 */

const GUESS_WORD_SET = new Set(PAANCH_GUESS_WORDS);

interface RoomPlayer {
  userId: string;
  nickname: string;
  nicknameKey: string;
  slot: 1 | 2;
  socket: WebSocket | null;
  guesses: PaanchGuessEntry[];
  finished: boolean;
  rematchReady: boolean;
  disconnectedAt: number | null;
  disconnectTimer: ReturnType<typeof setTimeout> | null;
}

export interface PaanchRoomState {
  gameId: string;
  status: PaanchStatus;
  areaKey: string | null;
  secretWord: string;
  winnerSlot: 1 | 2 | null;
  countdownEndsAt: number | null;
  version: number;
  players: RoomPlayer[];
  seenGuessIds: Set<string>;
  mutex: Promise<unknown>;
  saveChain: Promise<void>;
}

export interface PaanchOpponentView {
  slot: 1 | 2;
  nickname: string;
  online: boolean;
  disconnectedForMs: number | null;
  /** Marks only, never the guessed word itself -- the opponent's letters are never sent to the other player mid-match. */
  guessMarks: Array<PaanchGuessEntry["marks"]>;
  triesUsed: number;
  finished: boolean;
  rematchReady: boolean;
}

export interface PaanchRoomView {
  type: "state";
  gameId: string;
  status: PaanchStatus;
  yourSlot: 1 | 2 | null;
  winnerSlot: 1 | 2 | null;
  /** This player's own guesses, in full (word + marks) -- never the opponent's. */
  yourGuesses: PaanchGuessEntry[];
  yourFinished: boolean;
  yourRematchReady: boolean;
  maxTries: number;
  opponents: PaanchOpponentView[];
  countdownEndsAt: number | null;
  /** The secret word -- null until the match is actually over (won/draw/abandoned). */
  secretWord: string | null;
  disconnectGraceMs: number;
  version: number;
  serverMs: number;
  broadcastAt: number;
}

export type PaanchGuessRejectReason =
  | "not_found"
  | "not_a_player"
  | "not_active"
  | "countdown_active"
  | "already_finished"
  | "not_in_dictionary"
  | "stale_version";

export type PaanchGuessResult = { ok: true } | { ok: false; reason: PaanchGuessRejectReason };
export type PaanchJoinResult = { ok: true; room: PaanchRoomState; slot: 1 | 2 } | { ok: false };

function registry(): Map<string, PaanchRoomState> {
  return createRegistry<PaanchRoomState>("__garamPaanchRooms");
}

export function registryInstanceId(): string {
  return registryInstanceIdFor("__garamPaanchRooms");
}

const loading = new Map<string, Promise<PaanchRoomState | null>>();

function docToRoom(doc: PaanchGameDoc): PaanchRoomState {
  return {
    gameId: doc._id,
    status: doc.status,
    areaKey: doc.areaKey,
    secretWord: doc.secretWord,
    winnerSlot: doc.winnerSlot,
    countdownEndsAt: doc.countdownEndsAt ? doc.countdownEndsAt.getTime() : null,
    version: doc.version,
    players: doc.players.map((p, i) => ({
      userId: p.userId,
      nickname: p.nickname,
      nicknameKey: p.nicknameKey,
      slot: (i + 1) as 1 | 2,
      socket: null,
      guesses: p.guesses,
      finished: p.finished,
      rematchReady: p.rematchReady,
      disconnectedAt: null,
      disconnectTimer: null,
    })),
    seenGuessIds: new Set(),
    mutex: Promise.resolve(),
    saveChain: Promise.resolve(),
  };
}

async function loadRoomFromDb(gameId: string): Promise<PaanchRoomState | null> {
  const games = await paanchGamesCol();
  const doc = await games.findOne({ _id: gameId });
  if (!doc) return null;
  return docToRoom(doc);
}

let loggedRegistryAccess = false;

export async function getOrLoadRoom(gameId: string): Promise<PaanchRoomState | null> {
  if (!loggedRegistryAccess) {
    loggedRegistryAccess = true;
    console.log(`[paanchRooms] registry instance ${registryInstanceId()} (first access via getOrLoadRoom)`);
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

/** Called right after a second player joins (or activatePaanchGame picks the secret word) -- refreshes an already-connected room and pushes the update live. */
export async function syncRoomAfterJoin(gameId: string): Promise<void> {
  const reg = registry();
  const existing = reg.get(gameId);
  if (!existing) return;

  const games = await paanchGamesCol();
  const doc = await games.findOne({ _id: gameId });
  if (!doc) return;

  existing.status = doc.status;
  existing.secretWord = doc.secretWord;
  existing.winnerSlot = doc.winnerSlot;
  existing.countdownEndsAt = doc.countdownEndsAt ? doc.countdownEndsAt.getTime() : null;
  existing.version = doc.version;

  for (const p of doc.players) {
    if (!existing.players.some((ep) => ep.userId === p.userId)) {
      existing.players.push({
        userId: p.userId,
        nickname: p.nickname,
        nicknameKey: p.nicknameKey,
        slot: (existing.players.length + 1) as 1 | 2,
        socket: null,
        guesses: p.guesses,
        finished: p.finished,
        rematchReady: p.rematchReady,
        disconnectedAt: null,
        disconnectTimer: null,
      });
    }
  }

  broadcastRoom(existing);
}

function snapshotFor(room: PaanchRoomState) {
  return {
    status: room.status,
    secretWord: room.secretWord,
    winnerSlot: room.winnerSlot,
    countdownEndsAt: room.countdownEndsAt === null ? null : new Date(room.countdownEndsAt),
    version: room.version,
    players: room.players.map((p) => ({
      userId: p.userId,
      nickname: p.nickname,
      nicknameKey: p.nicknameKey,
      lastSeenAt: p.socket ? new Date() : null,
      disconnectedSince: p.disconnectedAt ? new Date(p.disconnectedAt) : null,
      guesses: p.guesses,
      finished: p.finished,
      rematchReady: p.rematchReady,
    })),
  };
}

async function persistOnce(gameId: string, room: PaanchRoomState, snapshot: ReturnType<typeof snapshotFor>): Promise<void> {
  const games = await paanchGamesCol();
  const toSet = { ...snapshot, updatedAt: new Date() };

  if (room.status === "won" || room.status === "draw" || room.status === "abandoned") {
    const updated = await games.findOneAndUpdate(
      { _id: gameId, status: { $nin: ["won", "draw", "abandoned"] } },
      { $set: toSet },
      { returnDocument: "after" },
    );
    if (updated) {
      await creditPaanchResult(updated);
    } else {
      await games.updateOne({ _id: gameId }, { $set: toSet });
    }
  } else {
    await games.updateOne({ _id: gameId }, { $set: toSet });
  }
}

function queueSave(room: PaanchRoomState): void {
  const snapshot = snapshotFor(room);
  room.saveChain = room.saveChain.then(() =>
    saveWithRetry(
      () => persistOnce(room.gameId, room, snapshot),
      (err) => console.error(`[paanchRooms] save permanently failed for game ${room.gameId} version ${snapshot.version}`, err),
    ),
  );
}

const TERMINAL_STATUSES: PaanchStatus[] = ["won", "draw", "abandoned"];
const EVICT_AFTER_MS = 60_000;

export function broadcastRoom(room: PaanchRoomState): void {
  const t0 = Date.now();
  for (const player of room.players) {
    const socket = player.socket;
    if (!socket || socket.readyState !== socket.OPEN) continue;
    const view = buildView(room, player.userId, t0);
    socket.send(JSON.stringify(view));
  }

  if (TERMINAL_STATUSES.includes(room.status)) {
    setTimeout(() => {
      const current = registry().get(room.gameId);
      if (current === room && TERMINAL_STATUSES.includes(current.status)) {
        registry().delete(room.gameId);
      }
    }, EVICT_AFTER_MS);
  }
}

function buildView(room: PaanchRoomState, userId: string | null, startedAt: number): PaanchRoomView {
  const me = userId ? room.players.find((p) => p.userId === userId) : undefined;
  const yourSlot = me ? me.slot : null;
  const matchOver = TERMINAL_STATUSES.includes(room.status);

  return {
    type: "state",
    gameId: room.gameId,
    status: room.status,
    yourSlot,
    winnerSlot: room.winnerSlot,
    yourGuesses: me ? me.guesses : [],
    yourFinished: me ? me.finished : false,
    yourRematchReady: me ? me.rematchReady : false,
    maxTries: GARAM_CONFIG.paanch.maxTries,
    opponents: room.players
      .filter((p) => p !== me)
      .map((p) => ({
        slot: p.slot,
        nickname: p.nickname,
        online: p.socket !== null && p.socket.readyState === p.socket.OPEN,
        disconnectedForMs: p.disconnectedAt ? Date.now() - p.disconnectedAt : null,
        guessMarks: p.guesses.map((g) => g.marks),
        triesUsed: p.guesses.length,
        finished: p.finished,
        rematchReady: p.rematchReady,
      })),
    countdownEndsAt: room.countdownEndsAt,
    secretWord: matchOver ? room.secretWord : null,
    disconnectGraceMs: GARAM_CONFIG.paanchPresence.disconnectGraceMs,
    version: room.version,
    serverMs: Date.now() - startedAt,
    broadcastAt: Date.now(),
  };
}

export async function getRoomView(gameId: string, userId: string | null): Promise<PaanchRoomView | null> {
  const room = await getOrLoadRoom(gameId);
  if (!room) return null;
  const t0 = Date.now();
  return buildView(room, userId, t0);
}

function finishMatch(room: PaanchRoomState, winnerSlot: 1 | 2 | null): void {
  room.status = winnerSlot ? "won" : "draw";
  room.winnerSlot = winnerSlot;
  room.version += 1;
  for (const p of room.players) {
    if (p.disconnectTimer) {
      clearTimeout(p.disconnectTimer);
      p.disconnectTimer = null;
    }
  }
  broadcastRoom(room);
  queueSave(room);
}

function doSubmitGuess(room: PaanchRoomState, opts: { userId: string; word: string; guessId: string; clientVersion?: number }): PaanchGuessResult {
  if (room.seenGuessIds.has(opts.guessId)) {
    return { ok: true }; // already applied -- a retried/duplicate send, treated as a no-op success
  }

  const player = room.players.find((p) => p.userId === opts.userId);
  if (!player) return { ok: false, reason: "not_a_player" };
  if (room.status !== "active") return { ok: false, reason: "not_active" };
  if (room.countdownEndsAt !== null && Date.now() < room.countdownEndsAt) return { ok: false, reason: "countdown_active" };
  if (player.finished) return { ok: false, reason: "already_finished" };
  if (typeof opts.clientVersion === "number" && opts.clientVersion !== room.version) return { ok: false, reason: "stale_version" };

  const word = opts.word.toLowerCase();
  if (word.length !== PAANCH_WORD_LENGTH || !GUESS_WORD_SET.has(word)) return { ok: false, reason: "not_in_dictionary" };

  room.seenGuessIds.add(opts.guessId);
  if (room.seenGuessIds.size > 64) {
    const [oldest] = room.seenGuessIds;
    room.seenGuessIds.delete(oldest);
  }

  const marks = markGuess(room.secretWord, word);
  player.guesses.push({ word, marks });
  const correct = isWordGuessed(marks);
  if (correct || player.guesses.length >= GARAM_CONFIG.paanch.maxTries) {
    player.finished = true;
  }
  room.version += 1;

  if (correct) {
    // First correct guess to actually apply wins -- this runs inside the
    // room's mutex (see submitGuess), so a near-simultaneous second correct
    // guess from the other player is strictly ordered after this and finds
    // the match already over.
    finishMatch(room, player.slot);
  } else if (room.players.every((p) => p.finished)) {
    finishMatch(room, null);
  } else {
    broadcastRoom(room);
    queueSave(room);
  }

  return { ok: true };
}

export async function submitGuess(
  gameId: string,
  opts: { userId: string; word: string; guessId: string; version?: number },
): Promise<PaanchGuessResult> {
  const room = await getOrLoadRoom(gameId);
  if (!room) return { ok: false, reason: "not_found" };

  const { result, next } = chainMutex(room.mutex, async () =>
    doSubmitGuess(room, { userId: opts.userId, word: opts.word, guessId: opts.guessId, clientVersion: opts.version }),
  );
  room.mutex = next;
  return result;
}

export type PaanchEndResult = { ok: true } | { ok: false; reason: "not_found" | "not_a_player" };

/** "End game" -- a deliberate leave, immediate forfeit, no grace period. */
export async function endRoomGame(gameId: string, userId: string): Promise<PaanchEndResult> {
  const room = await getOrLoadRoom(gameId);
  if (!room) return { ok: false, reason: "not_found" };

  const { result, next } = chainMutex(room.mutex, async () => {
    const player = room.players.find((p) => p.userId === userId);
    if (!player) return { ok: false as const, reason: "not_a_player" as const };

    if (room.status === "waiting") {
      registry().delete(gameId);
      const games = await paanchGamesCol();
      await games.deleteOne({ _id: gameId, status: "waiting" });
      return { ok: true as const };
    }

    if (room.status === "active") {
      const otherSlot: 1 | 2 = player.slot === 1 ? 2 : 1;
      finishMatch(room, otherSlot);
    }

    return { ok: true as const };
  });
  room.mutex = next;
  return result;
}

/** Both players must request a rematch before a fresh match starts -- unlike Connect4/Jodi's single-tap rematch. */
export type PaanchRematchResult = { ok: true; started: boolean } | { ok: false; reason: "not_found" | "not_a_player" | "not_over" };

export async function requestRematch(gameId: string, userId: string): Promise<PaanchRematchResult> {
  const room = await getOrLoadRoom(gameId);
  if (!room) return { ok: false, reason: "not_found" };

  const { result, next } = chainMutex(room.mutex, async () => {
    if (!TERMINAL_STATUSES.includes(room.status)) return { ok: false as const, reason: "not_over" as const };
    const player = room.players.find((p) => p.userId === userId);
    if (!player) return { ok: false as const, reason: "not_a_player" as const };

    player.rematchReady = true;
    room.version += 1;
    broadcastRoom(room);
    queueSave(room);

    if (room.players.every((p) => p.rematchReady)) {
      await startFreshMatch(room);
      return { ok: true as const, started: true };
    }
    return { ok: true as const, started: false };
  });
  room.mutex = next;
  return result;
}

async function startFreshMatch(room: PaanchRoomState): Promise<void> {
  const now = new Date();
  const secretWord = await pickAndRecordSecretWord(room.players.map((p) => p.userId), now);

  room.status = "active";
  room.winnerSlot = null;
  room.secretWord = secretWord;
  room.countdownEndsAt = now.getTime() + GARAM_CONFIG.paanch.countdownMs;
  room.version += 1;
  for (const p of room.players) {
    p.guesses = [];
    p.finished = false;
    p.rematchReady = false;
  }
  broadcastRoom(room);
  queueSave(room);
}

async function forfeitByDisconnect(room: PaanchRoomState, userId: string): Promise<void> {
  const { result, next } = chainMutex(room.mutex, async () => {
    if (room.status !== "active") return;
    const player = room.players.find((p) => p.userId === userId);
    if (!player || player.socket) return; // reconnected before the grace period ran out

    const otherSlot: 1 | 2 = player.slot === 1 ? 2 : 1;
    finishMatch(room, otherSlot);
  });
  room.mutex = next;
  await result;
}

export async function attachSocket(gameId: string, userId: string, socket: WebSocket): Promise<PaanchJoinResult> {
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

  broadcastRoom(room);
  return { ok: true, room, slot: player.slot };
}

export function detachSocket(gameId: string, userId: string, socket: WebSocket): void {
  const room = registry().get(gameId);
  if (!room) return;
  const player = room.players.find((p) => p.userId === userId);
  if (!player || player.socket !== socket) return;

  player.socket = null;
  player.disconnectedAt = Date.now();
  player.disconnectTimer = setTimeout(() => {
    void forfeitByDisconnect(room, userId);
  }, GARAM_CONFIG.paanchPresence.disconnectGraceMs);

  broadcastRoom(room);
}

/** Account deletion: forfeit/cancel any room this account is currently live in. */
export async function removeUserFromPaanchRooms(userId: string): Promise<void> {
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
