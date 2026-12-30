// All tunable numbers for GARAM live here, per spec. Times are in ms unless named otherwise.

export const GARAM_CONFIG = {
  // Rule 3: melt window while held
  melt: {
    minSeconds: 8,
    maxSeconds: 60,
    // Grace period for LET GO vs server clock (rule 5)
    graceMs: 300,
    // How much a "hot" core (see heat.ts) skews the melt-time distribution
    // toward the minimum. 0 = uniform, 1 = fully skewed to minSeconds.
    hotSkewMax: 0.7,
  },

  // Rule 4: points = floor(seconds^2 / 2)
  points: {
    formula: (heldSeconds: number) => Math.floor((heldSeconds * heldSeconds) / 2),
  },

  // Rule 7: pass link lifecycle
  passLink: {
    firstWindowMs: 2 * 60 * 60 * 1000, // 2h to be taken
    resendWindowMs: 1 * 60 * 60 * 1000, // 1h to resend after returning
  },

  // Rule 7: holder who never passes
  holdPassTimeoutMs: 2 * 60 * 60 * 1000,

  // Rule 8: quiet hours (Asia/Kolkata), timers pause in this window
  quietHours: {
    timezone: "Asia/Kolkata",
    startHour: 23, // 11pm
    endHour: 7, // 7am
  },

  // Rule 9: cooldown before the same player can hold again
  cooldown: {
    othersNeededDefault: 2,
    othersNeededSmallGroup: 1,
    smallGroupThreshold: 4, // fewer than this many joined players => relaxed cooldown
  },

  // Rule 10: streak
  streak: {
    timezone: "Asia/Kolkata",
    // day number (1-indexed) -> distinct players required that day
    distinctPlayersRequired: (day: number) => {
      if (day <= 3) return 3;
      if (day <= 7) return 5;
      return 8;
    },
    // never ask for more than this fraction of players active in the last 3 days
    maxFractionOfActivePlayers: 0.6,
    minRequiredFloor: 2,
    activeWindowMs: 3 * 24 * 60 * 60 * 1000,
  },

  // Rule 11: melt consequences. A new core is free immediately, and anyone
  // -- including whoever just melted it -- can take it right away.
  meltConsequences: {
    newCoreDelayMs: 0,
  },

  // Rule 12: shield
  shield: {
    earnEveryMs: 7 * 24 * 60 * 60 * 1000,
    maxStock: 1,
  },

  // Rule 13: practice hold (first ever hold for a player)
  practiceHold: {
    minSafeSeconds: 15,
  },

  // Leaderboard
  leaderboard: {
    timezone: "Asia/Kolkata",
    weekResetWeekday: 1, // Monday
  },

  // Polling cadence while held (client -> server). A fallback only -- a melt
  // or pass reaches the hold screen instantly via the WebSocket push in
  // useLiveSignal (server.ts's Change Stream watcher), so this is just a
  // backstop for a missed/dropped socket message, not the primary sync path.
  pollMs: 3000,

  // Connect 4 presence: a player's view-poll/move doubles as a heartbeat, so
  // going longer than onlineTimeoutMs without one counts as offline; staying
  // offline past disconnectGraceMs forfeits the match to the other player.
  c4Presence: {
    onlineTimeoutMs: 10 * 1000,
    disconnectGraceMs: 30 * 1000,
  },

  // Shared by Connect4's and Jodi's touchPresence: a heartbeat write is only
  // actually issued if the stored lastSeenAt is older than this -- every poll
  // in between matches zero documents (its filter excludes already-fresh
  // players) and so writes nothing, avoiding a majority-write-concern round
  // trip on every single 1-2s poll. Must stay comfortably below both
  // presence timeouts above/below so staleness is still caught in time.
  presenceHeartbeatMinIntervalMs: 5 * 1000,

  // Connect 4 lifetime scoring, credited to each account on every finished
  // match (win/draw/loss, including a forfeit) -- feeds the leaderboards.
  c4Points: {
    win: 3,
    draw: 1,
    loss: 0,
  },

  // Jodi (memory match): how long a wrong pair stays face-up before it's
  // auto-flipped back and the turn passes (lazy, same no-cron pattern as
  // everything else -- see resolveJodiMismatch).
  jodiMismatchDelayMs: 1200,

  // Jodi's own abandonment rule: a turn stuck this long forfeits the match to
  // the other player, but only once at least minPairsForForfeit pairs have
  // been found -- otherwise the match is void. Separate from Connect4's much
  // shorter online/offline presence timeout.
  jodiTurnTimeout: {
    timeoutMs: 24 * 60 * 60 * 1000,
    minPairsForForfeit: 5,
  },

  // Jodi lifetime scoring -- separate scale from Connect4's, since Jodi
  // matches are longer and the spec calls for a bigger win/draw/loss spread.
  jodiPoints: {
    win: 10,
    draw: 5,
    loss: 2,
  },

  // Jodi live-play polling cadence -- fallback only while the WebSocket is
  // down; the live state itself is pushed directly (see jodiRooms.ts).
  jodiPollMs: 3000,

  // Paanch (word race): 6 tries per player, a short countdown before guessing
  // opens, and the same disconnect/forfeit timing as Connect4 (not Jodi's) --
  // closing the tab mid-match is a real abandonment here, since there's no
  // turn structure to wait out.
  paanch: {
    maxTries: 6,
    countdownMs: 3 * 1000,
  },
  paanchPresence: {
    onlineTimeoutMs: 10 * 1000,
    disconnectGraceMs: 30 * 1000,
  },
  paanchPoints: {
    win: 10,
    draw: 5,
    loss: 2,
  },
  // Daily mode's tries-used -> points table (0 tries used = never solved it).
  paanchDailyPoints: [20, 17, 14, 11, 8, 5] as const,
  paanchPollMs: 3000,

  // Platform-wide "N online" count on /games: any account whose lastActiveAt
  // is within onlineTimeoutMs counts as online, across every game/area --
  // not scoped to one area or one game, unlike Connect4/Jodi's own presence.
  platformPresence: {
    onlineTimeoutMs: 30 * 1000,
    pollMs: 15 * 1000,
  },
} as const;

export type GaramConfig = typeof GARAM_CONFIG;
