export type CoreState = "free" | "held" | "waiting_to_pass" | "sent" | "melted";

export type PassLinkStatus = "pending" | "claimed" | "returned" | "expired";

export type StreakResult = "met" | "missed";

/**
 * One account per real person, signed in with Google -- the single source
 * of truth for nickname (globally unique) and lifetime points/stats across
 * both games. Replaces the old anonymous per-device/per-group identity.
 */
export interface UserDoc {
  _id: string;
  googleSub: string;
  email: string;
  /** Null until the one-time nickname step after first sign-in. */
  nickname: string | null;
  /** Case-insensitive match key for `nickname` (see rules/nickname.ts); globally unique while set. */
  nicknameKey: string | null;
  /** Lifetime sum of safe GARAM hold points, across every group this account has ever joined. */
  garamPoints: number;
  c4Wins: number;
  c4Losses: number;
  c4Draws: number;
  c4Points: number;
  /** Jodi results against another real player only -- bot matches never credit these (see creditJodiResult). */
  jodiWins: number;
  jodiLosses: number;
  jodiDraws: number;
  jodiPoints: number;
  /** Paanch match results -- practice and daily never credit these (see creditPaanchResult). */
  paanchWins: number;
  paanchLosses: number;
  paanchDraws: number;
  paanchPoints: number;
  /** Bumped by touchPresence() on every /api/me call -- drives the platform-wide "N online" count. */
  lastActiveAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface GroupDoc {
  _id: string;
  name: string;
  area: string;
  /** Normalized form of `area` (see rules/area.ts), for matching players into the same group. */
  areaKey: string;
  inviteCode: string;
  createdAt: Date;
  streakDay: number;
  streakDayStartedAt: Date;
  shieldAvailable: boolean;
  shieldEarnedAt: Date | null;
  weekStartedAt: Date;
}

export interface CoreDoc {
  _id: string; // same as groupId, one core per group
  groupId: string;
  state: CoreState;
  holderId: string | null;
  heldAt: Date | null;
  /** Server-only secret melt deadline. Never serialize this to a client response. */
  meltAt: Date | null;
  isPracticeHold: boolean;
  /** Set when state becomes waiting_to_pass; cleared once passed/taken. */
  pointsPendingSave: number | null;
  lastMeltedAt: Date | null;
  /** When state is sent/waiting_to_pass(returned), tracks the active passLink id. */
  activePassLinkId: string | null;
  /** True once a returned link has used its 1h resend window and is awaiting resend. */
  returnedAwaitingResend: boolean;
  returnedAt: Date | null;
  /** Set when state becomes waiting_to_pass (fresh, not yet sent); drives the 2h "never passes" timeout. Cleared on pass/return/free. */
  waitingToPassSince: Date | null;
  updatedAt: Date;
}

export interface PlayerDoc {
  _id: string;
  groupId: string;
  /** The account (UserDoc) this player row belongs to. */
  userId: string;
  /** Snapshot of the account's nickname at join time (nickname changes afterward don't rewrite old rows). */
  nickname: string;
  /** Case-insensitive match key for `nickname` (see rules/nickname.ts). */
  nicknameKey: string;
  area: string;
  firstHoldDone: boolean;
  joinedAt: Date;
  leftAt: Date | null;
}

export interface HoldDoc {
  _id: string;
  groupId: string;
  playerId: string;
  startedAt: Date;
  endedAt: Date | null;
  outcome: "safe" | "melted" | null;
  points: number;
  /** Server-only; copied from core.meltAt at hold creation for audit, never sent to client. */
  meltAt: Date;
  isPractice: boolean;
  streakDayAtStart: number;
}

export interface PassLinkDoc {
  _id: string;
  groupId: string;
  token: string;
  fromPlayerId: string;
  status: PassLinkStatus;
  createdAt: Date;
  expiresAt: Date;
  claimedByPlayerId: string | null;
  claimedAt: Date | null;
  isResend: boolean;
}

export interface StreakDayDoc {
  _id: string;
  groupId: string;
  dayNumber: number;
  startedAt: Date;
  endedAt: Date | null;
  result: StreakResult | null;
  distinctHolders: string[];
}

export type C4Status = "waiting" | "active" | "won" | "draw" | "abandoned";
/** 0 = empty, 1/2 = which player's piece occupies a cell. */
export type C4Cell = 0 | 1 | 2;

export interface C4PlayerSlot {
  userId: string;
  nickname: string;
  /** Case-insensitive match key for `nickname` (see rules/nickname.ts), so two players in one game can't share a name. */
  nicknameKey: string;
  /** Last time this player's browser was confirmed present (a view poll or a move doubles as a heartbeat). Null until their first poll. */
  lastSeenAt: Date | null;
  /** Set once lastSeenAt goes stale past c4Presence.onlineTimeoutMs; cleared the instant they're seen again. Still set past disconnectGraceMs ends the match in their opponent's favor. */
  disconnectedSince: Date | null;
}

export interface C4GameDoc {
  _id: string;
  status: C4Status;
  board: C4Cell[][];
  /** Index 0 is slot 1 (goes first), index 1 is slot 2. */
  players: C4PlayerSlot[];
  turnSlot: 1 | 2;
  winnerSlot: 1 | 2 | null;
  /** The most recently dropped piece, so the client can keep it highlighted after the drop animation settles. Null until the first move. */
  lastMove: { row: number; col: number } | null;
  /** The 4 (or more) connected cells that won the game. Null until status is "won". */
  winningLine: Array<{ row: number; col: number }> | null;
  /** Optimistic-concurrency guard: a move only applies if this matches, same spirit as every other atomic transition in this app. */
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

export type JodiStatus = "waiting" | "active" | "won" | "draw" | "abandoned";
export type JodiFlipOutcome = "opened_first" | "opened_second_match" | "opened_second_mismatch";

/** One entry per flip, in order -- the source of truth for "replay every missed flip" on return. */
export interface JodiFlipLogEntry {
  index: number;
  slot: 1 | 2;
  outcome: JodiFlipOutcome;
  at: Date;
}

export interface JodiPlayerSlot {
  userId: string;
  nickname: string;
  /** Case-insensitive match key for `nickname` (see rules/nickname.ts), so two players in one game can't share a name. */
  nicknameKey: string;
  lastSeenAt: Date | null;
  disconnectedSince: Date | null;
  /** How many `flipLog` entries this player has already been shown -- gates further moves until they've replayed what they missed. */
  seenFlipCount: number;
}

export interface JodiGameDoc {
  _id: string;
  status: JodiStatus;
  /** 48 symbol ids, two of each -- server-only secret, never sent whole to a client (see getJodiView's fairness-safe board). */
  board: string[];
  revealed: boolean[];
  revealedBy: Array<1 | 2 | null>;
  /** Indices currently face-up this turn but not yet resolved (0, 1, or 2 entries). */
  open: number[];
  /** When a pending mismatch auto-resolves (flips back + passes the turn); null when nothing is pending. */
  pendingMismatchAt: Date | null;
  /** [slot1 score, slot2 score]. */
  scores: [number, number];
  turnSlot: 1 | 2;
  pairsFound: number;
  winnerSlot: 1 | 2 | null;
  /** Index 0 is slot 1, index 1 is slot 2. */
  players: JodiPlayerSlot[];
  /** Who started this match (random for a fresh match); the next rematch is started by the other slot. */
  startedBySlot: 1 | 2;
  /** When the current turn began -- drives the 24h stuck-turn forfeit rule. */
  turnStartedAt: Date;
  flipLog: JodiFlipLogEntry[];
  /** Optimistic-concurrency guard, same pattern as C4GameDoc.version. */
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

export type PaanchStatus = "waiting" | "active" | "won" | "draw" | "abandoned";
export type PaanchMark = "correct" | "present" | "absent";

export interface PaanchGuessEntry {
  word: string;
  marks: PaanchMark[];
}

export interface PaanchPlayerSlot {
  userId: string;
  nickname: string;
  /** Case-insensitive match key for `nickname` (see rules/nickname.ts), so two players in one game can't share a name. */
  nicknameKey: string;
  /** Last time this player's browser was confirmed present (same presence shape as C4PlayerSlot -- Paanch uses Connect4's disconnect-forfeit rule, not Jodi's). */
  lastSeenAt: Date | null;
  disconnectedSince: Date | null;
  guesses: PaanchGuessEntry[];
  finished: boolean;
  /** Both must request a rematch before a fresh match starts -- unlike Connect4/Jodi's single-tap rematch. */
  rematchReady: boolean;
}

export interface PaanchGameDoc {
  _id: string;
  status: PaanchStatus;
  /** Matched by area, unlike Connect4/Jodi (see "Location" in CLAUDE.md) -- null for a challenge-link game (no area involved). */
  areaKey: string | null;
  /** Server-only secret, never sent whole to a client (see buildView's fairness-safe projection). */
  secretWord: string;
  /** Index 0 is slot 1, index 1 is slot 2. */
  players: PaanchPlayerSlot[];
  winnerSlot: 1 | 2 | null;
  /** Epoch-anchored countdown: guesses before this instant are rejected ("countdown_active"). Null once elapsed/not applicable (e.g. still waiting for an opponent). */
  countdownEndsAt: Date | null;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

/** A shareable "Challenge a friend" link -- separate from the game doc so a stale/reused token can be checked without touching live room state. */
export interface PaanchChallengeDoc {
  _id: string; // the token
  gameId: string;
  fromUserId: string;
  createdAt: Date;
}

/** One row per (account, secret word) -- "a new word every game": a word neither/none of the match's accounts have played wins first; otherwise the longest-ago-played word is picked. Covers match and practice modes alike. */
export interface PaanchWordHistoryDoc {
  _id: string;
  userId: string;
  word: string;
  lastPlayedAt: Date;
}

export type PaanchDailyResult = "won" | "lost";

/** Enforces one daily play per account per day and backs daily scoring. `_id` is `${userId}:${dateKey}`. */
export interface PaanchDailyPlayDoc {
  _id: string;
  userId: string;
  dateKey: string;
  guesses: PaanchGuessEntry[];
  result: PaanchDailyResult;
  pointsEarned: number;
  playedAt: Date;
}
