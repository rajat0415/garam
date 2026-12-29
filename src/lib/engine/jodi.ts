import { jodiGamesCol, usersCol } from "@/lib/db/collections";
import { newId } from "@/lib/auth/ids";
import { normalizeAreaKey } from "@/lib/rules/area";
import {
  JODI_CARDS,
  JODI_PAIRS,
  JODI_SYMBOLS,
  flipJodiCard,
  isJodiMatchOver,
  jodiOutcome,
  jodiRematchStarter,
  jodiTurnTimeoutWinner,
  resolveJodiMismatch,
  shuffleJodiBoard,
  type JodiCoreState,
} from "@/lib/rules/jodi";
import { chooseJodiBotFlip, createJodiBotMemory, botWitnessCard } from "@/lib/rules/jodiBot";
import { GARAM_CONFIG } from "@/lib/config";
import type { JodiBotDifficulty, JodiGameDoc, JodiStatus } from "@/types/domain";

const ACTIVE_STATUSES: JodiStatus[] = ["waiting", "active"];
const BOT_LOOP_GUARD = JODI_CARDS; // hard ceiling on bot-move iterations per resolve, impossible to exceed legitimately

function coreStateFromDoc(game: JodiGameDoc): JodiCoreState {
  return {
    board: game.board,
    revealed: game.revealed,
    revealedBy: game.revealedBy,
    open: game.open,
    pendingMismatchAt: game.pendingMismatchAt ? game.pendingMismatchAt.getTime() : null,
    scores: game.scores,
    turnSlot: game.turnSlot,
    pairsFound: game.pairsFound,
  };
}

function freshGameFields(opts: {
  gameId: string;
  areaKey: string;
  area: string;
  players: JodiGameDoc["players"];
  vsComputer: boolean;
  botDifficulty: JodiBotDifficulty | null;
  startedBySlot: 1 | 2;
  now: Date;
}): JodiGameDoc {
  const board = shuffleJodiBoard(JODI_SYMBOLS);
  return {
    _id: opts.gameId,
    areaKey: opts.areaKey,
    area: opts.area,
    status: "active",
    vsComputer: opts.vsComputer,
    botDifficulty: opts.botDifficulty,
    botMemory: opts.vsComputer ? createJodiBotMemory(opts.botDifficulty ?? "medium") : null,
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

function freshPlayerSlot(opts: {
  userId: string;
  nickname: string;
  nicknameKey: string;
  isBot: boolean;
  now: Date;
}): JodiGameDoc["players"][number] {
  return {
    userId: opts.userId,
    nickname: opts.nickname,
    nicknameKey: opts.nicknameKey,
    lastSeenAt: opts.isBot ? opts.now : null,
    disconnectedSince: null,
    isBot: opts.isBot,
    seenFlipCount: 0,
  };
}

/**
 * Matches a player into a Jodi game: resumes one they're already in, joins
 * someone else's single-player waiting game for the same area, or starts a
 * new one -- same get-or-create spirit as Connect4's findOrJoinC4Game. A
 * `vsComputer` request always starts (or resumes) a solo match against the
 * bot instead, never matched with another area player.
 */
export async function findOrJoinJodiGame(opts: {
  area: string;
  userId: string;
  vsComputer?: boolean;
  botDifficulty?: JodiBotDifficulty;
}): Promise<{ gameId: string }> {
  const games = await jodiGamesCol();
  const areaKey = normalizeAreaKey(opts.area);
  const now = new Date();

  const user = await (await usersCol()).findOne({ _id: opts.userId });
  if (!user?.nickname || !user.nicknameKey) {
    throw new Error("Account has no nickname yet");
  }
  const { nickname, nicknameKey } = user;

  if (opts.vsComputer) {
    const existingBotGame = await games.findOne(
      { areaKey, status: { $in: ACTIVE_STATUSES }, vsComputer: true, "players.userId": opts.userId },
      { sort: { createdAt: -1 } },
    );
    if (existingBotGame) {
      await resolveJodiGame(existingBotGame._id, now);
      return { gameId: existingBotGame._id };
    }

    const gameId = newId();
    const startedBySlot: 1 | 2 = Math.random() < 0.5 ? 1 : 2;
    const difficulty = opts.botDifficulty ?? "medium";
    const game = freshGameFields({
      gameId,
      areaKey,
      area: opts.area,
      vsComputer: true,
      botDifficulty: difficulty,
      startedBySlot,
      now,
      players: [
        freshPlayerSlot({ userId: opts.userId, nickname, nicknameKey, isBot: false, now }),
        freshPlayerSlot({ userId: `bot:${gameId}`, nickname: "Computer", nicknameKey: "computer", isBot: true, now }),
      ],
    });
    await games.insertOne(game);
    await resolveJodiGame(gameId, now);
    return { gameId };
  }

  const existing = await games.findOne(
    { areaKey, status: { $in: ACTIVE_STATUSES }, vsComputer: false, "players.userId": opts.userId },
    { sort: { createdAt: -1 } },
  );
  if (existing) {
    await resolveJodiGame(existing._id, now);
    return { gameId: existing._id };
  }

  const joined = await games.findOneAndUpdate(
    {
      areaKey,
      status: "waiting",
      vsComputer: false,
      players: { $size: 1 },
      "players.userId": { $ne: opts.userId },
    },
    [
      {
        $set: {
          players: { $concatArrays: ["$players", [freshPlayerSlot({ userId: opts.userId, nickname, nicknameKey, isBot: false, now })]] },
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
    await resolveJodiGame(joined._id, now);
    return { gameId: joined._id };
  }

  const gameId = newId();
  const game = freshGameFields({
    gameId,
    areaKey,
    area: opts.area,
    vsComputer: false,
    botDifficulty: null,
    startedBySlot: 1, // placeholder -- the real match doesn't start until a second player joins, above
    now,
    players: [freshPlayerSlot({ userId: opts.userId, nickname, nicknameKey, isBot: false, now })],
  });
  game.status = "waiting";
  await games.insertOne(game);
  return { gameId };
}

/**
 * Records that `userId` was just seen (a view poll or a flip), clearing any
 * disconnect timer. Same throttled-write shape as Connect4's touchPresence:
 * the filter only matches a stale (or mid-disconnect) player, so a poll that
 * finds nothing to update writes nothing at all instead of paying a
 * write-concern round trip on every single 1-2s poll.
 */
async function touchPresence(gameId: string, userId: string, now: Date): Promise<void> {
  const games = await jodiGamesCol();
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

async function creditJodiResult(game: JodiGameDoc): Promise<void> {
  // Bot matches never touch the leaderboard -- there's no second real player to credit, and it
  // would otherwise be free farmable points against an opponent with capped memory.
  if (game.vsComputer) return;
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

type FlipAttempt =
  | { ok: true; outcome: "opened_first" | "opened_second_match" | "opened_second_mismatch"; game: JodiGameDoc }
  | { ok: false; reason: "not_active" | "not_your_turn" | "pending_mismatch" | "invalid_flip" | "conflict" };

/**
 * Applies one flip (by whichever slot is asked for -- the caller has already
 * checked that it's really that slot's turn to ask, human or bot) against a
 * freshly-read `game`, atomically. Shared by both the human-facing
 * applyJodiFlip and the bot's own turn loop, so there's exactly one place
 * that knows how to mutate a Jodi game doc.
 */
async function attemptFlip(gameId: string, requestedSlot: 1 | 2, index: number, now: Date): Promise<FlipAttempt> {
  const games = await jodiGamesCol();
  const game = await games.findOne({ _id: gameId });
  if (!game || game.status !== "active") return { ok: false, reason: "not_active" };
  if (game.turnSlot !== requestedSlot) return { ok: false, reason: "not_your_turn" };
  if (game.pendingMismatchAt !== null) return { ok: false, reason: "pending_mismatch" };

  const core = coreStateFromDoc(game);
  const result = flipJodiCard(core, index, now.getTime());
  if (!result.ok) return { ok: false, reason: "invalid_flip" };

  const flipLogEntry = { index, slot: requestedSlot, outcome: result.outcome, at: now };

  let botMemory = game.botMemory;
  if (game.vsComputer && botMemory) {
    botMemory = botWitnessCard(botMemory, index, game.board[index]);
  }

  let status: JodiStatus = "active";
  let winnerSlot: 1 | 2 | null = null;
  if (result.outcome === "opened_second_match" && isJodiMatchOver(result.state)) {
    const outcome = jodiOutcome(result.state);
    status = outcome === "draw" ? "draw" : "won";
    winnerSlot = outcome === "p1" ? 1 : outcome === "p2" ? 2 : null;
  }

  // Whoever is actually present right now (the mover themselves, the bot, or
  // anyone else currently polling) has, in effect, just watched this flip
  // happen live -- so their own seenFlipCount advances immediately and they
  // never see a "replay" of a flip they were there for. Only a player who's
  // genuinely gone stale (hasn't been seen within the normal online window)
  // falls behind, which is exactly what should trigger a replay once they're
  // back (see pendingReplay in getJodiView).
  const newFlipLogLength = game.flipLog.length + 1;
  const onlineTimeoutMs = GARAM_CONFIG.c4Presence.onlineTimeoutMs;
  const players = game.players.map((p, i) => {
    const isMover = i === requestedSlot - 1;
    const lastSeen = p.lastSeenAt ?? game.createdAt;
    const stillOnline = isMover || p.isBot || now.getTime() - lastSeen.getTime() <= onlineTimeoutMs;
    return stillOnline ? { ...p, seenFlipCount: newFlipLogLength } : p;
  });

  const updated = await games.findOneAndUpdate(
    { _id: gameId, version: game.version, status: "active" },
    {
      $set: {
        revealed: result.state.revealed,
        revealedBy: result.state.revealedBy,
        open: result.state.open,
        pendingMismatchAt: result.state.pendingMismatchAt === null ? null : new Date(result.state.pendingMismatchAt),
        scores: result.state.scores,
        pairsFound: result.state.pairsFound,
        turnSlot: result.state.turnSlot,
        ...(result.state.turnSlot !== game.turnSlot ? { turnStartedAt: now } : {}),
        status,
        winnerSlot,
        botMemory,
        players,
        version: game.version + 1,
        updatedAt: now,
      },
      $push: { flipLog: flipLogEntry },
    },
    { returnDocument: "after" },
  );
  if (!updated) return { ok: false, reason: "conflict" };

  if (status === "won" || status === "draw") {
    await creditJodiResult(updated);
  }

  return { ok: true, outcome: result.outcome, game: updated };
}

/** Lets the bot keep flipping on its own behalf as long as it's its turn and nothing is pending. */
async function runBotTurn(gameId: string, now: Date): Promise<void> {
  const games = await jodiGamesCol();
  for (let i = 0; i < BOT_LOOP_GUARD; i++) {
    const game = await games.findOne({ _id: gameId });
    if (!game || game.status !== "active" || game.pendingMismatchAt !== null) return;
    const slot = game.players[game.turnSlot - 1];
    if (!slot?.isBot) return;

    const core = coreStateFromDoc(game);
    const memory = game.botMemory ?? createJodiBotMemory(game.botDifficulty ?? "medium");
    const index = chooseJodiBotFlip(core, memory);
    const attempt = await attemptFlip(gameId, game.turnSlot, index, now);
    if (!attempt.ok) return; // a conflicting concurrent write; the next resolve will retry
    if (attempt.outcome === "opened_second_mismatch" || attempt.game.status !== "active") return;
    // opened_first or a match: loop again (same player keeps going on a match, or plays its second card next).
  }
}

/**
 * Lazy resolution, same no-cron spirit as every other timer in this app:
 * flips back a pending mismatch and passes the turn once its ~1.2s window
 * has elapsed, forfeits a human-vs-human match whose turn has sat idle for
 * 24h (only once at least 5 pairs were found, per the spec), and lets the
 * bot play out its own turn(s) the instant it's actually its turn --
 * recomputed on every read/action, not a timer or cron job.
 */
async function resolveJodiGame(gameId: string, now: Date): Promise<JodiGameDoc | null> {
  const games = await jodiGamesCol();
  let game = await games.findOne({ _id: gameId });
  if (!game || game.status !== "active") return game;

  if (!game.vsComputer && game.pendingMismatchAt === null) {
    const elapsedMs = now.getTime() - game.turnStartedAt.getTime();
    const { timeoutMs, minPairsForForfeit } = GARAM_CONFIG.jodiTurnTimeout;
    if (elapsedMs >= timeoutMs) {
      const winnerSlot = jodiTurnTimeoutWinner({
        turnSlot: game.turnSlot,
        pairsFound: game.pairsFound,
        elapsedMs,
        timeoutMs,
        minPairsForForfeit,
      });
      const ended = await games.findOneAndUpdate(
        { _id: gameId, status: "active", version: game.version },
        { $set: { status: "abandoned", winnerSlot, updatedAt: now } },
        { returnDocument: "after" },
      );
      if (ended) {
        if (winnerSlot) await creditJodiResult(ended);
        return ended;
      }
      game = (await games.findOne({ _id: gameId })) ?? game;
    }
  }

  if (game.status === "active" && game.pendingMismatchAt !== null && now.getTime() >= game.pendingMismatchAt.getTime()) {
    const resolved = resolveJodiMismatch(coreStateFromDoc(game), now.getTime());
    const updated = await games.findOneAndUpdate(
      { _id: gameId, status: "active", version: game.version },
      {
        $set: {
          open: resolved.open,
          pendingMismatchAt: null,
          turnSlot: resolved.turnSlot,
          turnStartedAt: now,
          version: game.version + 1,
          updatedAt: now,
        },
      },
      { returnDocument: "after" },
    );
    if (updated) game = updated;
  }

  if (game.status === "active") {
    await runBotTurn(gameId, now);
    game = (await games.findOne({ _id: gameId })) ?? game;
  }

  return game;
}

export interface JodiViewPlayer {
  slot: 1 | 2;
  nickname: string;
  online: boolean;
  isBot: boolean;
}

export interface JodiReplayEntry {
  index: number;
  slot: 1 | 2;
  outcome: "opened_first" | "opened_second_match" | "opened_second_mismatch";
  /** Safe to include even for a now-face-down (mismatched) card: by the time a player returns, this flip already happened live in front of them had they been online -- see CLAUDE.md. */
  symbol: string;
}

export interface JodiView {
  gameId: string;
  area: string;
  status: JodiGameDoc["status"];
  vsComputer: boolean;
  /** Fairness-safe: null for any card nobody has flipped yet. */
  board: Array<string | null>;
  revealedBy: Array<1 | 2 | null>;
  open: number[];
  turnSlot: 1 | 2;
  yourSlot: 1 | 2 | null;
  winnerSlot: 1 | 2 | null;
  scores: [number, number];
  pairsFound: number;
  pairsLeft: number;
  players: JodiViewPlayer[];
  /** Every flip you missed while away, in order; you can't flip anything yourself until you've acknowledged these (POST .../replay-ack). */
  pendingReplay: JodiReplayEntry[];
  mismatchResolvesInMs: number | null;
  /** Remaining ms before the 24h stuck-turn forfeit, human-vs-human only. */
  turnDeadlineMs: number | null;
}

export async function getJodiView(gameId: string, userId: string | null): Promise<JodiView | null> {
  const now = new Date();
  if (userId) await touchPresence(gameId, userId, now);

  const game = await resolveJodiGame(gameId, now);
  if (!game) return null;

  const yourIndex = userId ? game.players.findIndex((p) => p.userId === userId) : -1;
  const yourSlot = yourIndex === -1 ? null : ((yourIndex + 1) as 1 | 2);
  const me = yourIndex === -1 ? null : game.players[yourIndex];

  const board: Array<string | null> = game.board.map((symbol, i) => (game.revealed[i] || game.open.includes(i) ? symbol : null));

  const pendingReplay: JodiReplayEntry[] = me
    ? game.flipLog.slice(me.seenFlipCount).map((e) => ({ index: e.index, slot: e.slot, outcome: e.outcome, symbol: game.board[e.index] }))
    : [];

  return {
    gameId: game._id,
    area: game.area,
    status: game.status,
    vsComputer: game.vsComputer,
    board,
    revealedBy: game.revealedBy,
    open: game.open,
    turnSlot: game.turnSlot,
    yourSlot,
    winnerSlot: game.winnerSlot,
    scores: game.scores,
    pairsFound: game.pairsFound,
    pairsLeft: JODI_PAIRS - game.pairsFound,
    players: game.players.map((p, i) => {
      const lastSeen = p.lastSeenAt ?? game.createdAt;
      const online = p.isBot || now.getTime() - lastSeen.getTime() <= GARAM_CONFIG.c4Presence.onlineTimeoutMs;
      return { slot: (i + 1) as 1 | 2, nickname: p.nickname, online, isBot: p.isBot };
    }),
    pendingReplay,
    mismatchResolvesInMs: game.pendingMismatchAt ? Math.max(0, game.pendingMismatchAt.getTime() - now.getTime()) : null,
    turnDeadlineMs:
      !game.vsComputer && game.status === "active"
        ? Math.max(0, GARAM_CONFIG.jodiTurnTimeout.timeoutMs - (now.getTime() - game.turnStartedAt.getTime()))
        : null,
  };
}

export type JodiFlipResult =
  | { ok: true }
  | {
      ok: false;
      reason:
        | "not_found"
        | "not_a_player"
        | "not_active"
        | "not_your_turn"
        | "pending_mismatch"
        | "pending_replay"
        | "invalid_flip"
        | "conflict";
    };

export async function applyJodiFlip(opts: { gameId: string; userId: string; index: number }): Promise<JodiFlipResult> {
  const now = new Date();
  await touchPresence(opts.gameId, opts.userId, now);

  const game = await resolveJodiGame(opts.gameId, now);
  if (!game) return { ok: false, reason: "not_found" };

  const slotIndex = game.players.findIndex((p) => p.userId === opts.userId);
  if (slotIndex === -1) return { ok: false, reason: "not_a_player" };
  const mySlot = (slotIndex + 1) as 1 | 2;
  const me = game.players[slotIndex];

  if (game.status !== "active") return { ok: false, reason: "not_active" };
  if (game.flipLog.length > me.seenFlipCount) return { ok: false, reason: "pending_replay" };
  if (game.turnSlot !== mySlot) return { ok: false, reason: "not_your_turn" };

  const attempt = await attemptFlip(opts.gameId, mySlot, opts.index, now);
  if (!attempt.ok) return { ok: false, reason: attempt.reason };

  if (attempt.game.status === "active") {
    await runBotTurn(opts.gameId, now);
  }

  return { ok: true };
}

/** Advances how many flips this player has been shown, unblocking their own next flip. */
export async function ackJodiReplay(opts: { gameId: string; userId: string }): Promise<void> {
  const games = await jodiGamesCol();
  const game = await games.findOne({ _id: opts.gameId });
  if (!game) return;
  await games.updateOne(
    { _id: opts.gameId, "players.userId": opts.userId },
    { $set: { "players.$[elem].seenFlipCount": game.flipLog.length } },
    { arrayFilters: [{ "elem.userId": opts.userId }] },
  );
}

export type JodiEndResult = { ok: true } | { ok: false; reason: "not_found" | "not_a_player" };

export async function endJodiGame(opts: { gameId: string; userId: string }): Promise<JodiEndResult> {
  const games = await jodiGamesCol();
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
    if (ended) await creditJodiResult(ended);
  }

  return { ok: true };
}

export type JodiRematchResult = { ok: true; gameId: string } | { ok: false; reason: "not_found" | "not_a_player" | "not_finished" };

/** Starts a fresh match between the same two players (or the same player and a fresh bot), alternating who starts per the spec. */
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
    userId: p.isBot ? `bot:${gameId}` : p.userId,
    lastSeenAt: p.isBot ? now : null,
    disconnectedSince: null,
    seenFlipCount: 0,
  }));

  const game = freshGameFields({
    gameId,
    areaKey: previous.areaKey,
    area: previous.area,
    vsComputer: previous.vsComputer,
    botDifficulty: previous.botDifficulty,
    startedBySlot,
    now,
    players,
  });
  await games.insertOne(game);
  if (previous.vsComputer) await resolveJodiGame(gameId, now);
  return { ok: true, gameId };
}

/**
 * Account deletion: ends any Jodi game this account is still in (same
 * consequence as "End game" -- cancel a solo lobby, forfeit an active
 * match), then anonymizes their nickname everywhere it's stored inline.
 */
export async function removeUserFromJodiGames(userId: string): Promise<void> {
  const games = await jodiGamesCol();
  const live = await games.find({ "players.userId": userId, status: { $in: ACTIVE_STATUSES } }).toArray();
  for (const game of live) {
    await endJodiGame({ gameId: game._id, userId });
  }

  await games.updateMany(
    { "players.userId": userId },
    { $set: { "players.$[elem].nickname": "(deleted)" } },
    { arrayFilters: [{ "elem.userId": userId }] },
  );
}
