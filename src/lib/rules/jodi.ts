// JODI: 1-on-1 memory match. Pure board/turn rules -- no DB, no API, no React
// here (see CLAUDE.md phase plan). Symbol ids double as the SVG asset name
// and the screen-reader label once a card is flipped (Phase J4).

export const JODI_PAIRS = 24;
export const JODI_CARDS = 48;
export const JODI_MISMATCH_DELAY_MS = 1200;

export const JODI_SYMBOLS: readonly string[] = [
  "auto-rickshaw",
  "chai-glass",
  "filter-coffee",
  "kite",
  "dosa",
  "steel-dabba",
  "diya",
  "brass-bell",
  "mango",
  "coconut",
  "umbrella",
  "scooter",
  "cricket-bat",
  "carrom-striker",
  "tabla",
  "peacock-feather",
  "jhumka",
  "matka",
  "pressure-cooker",
  "lock-and-key",
  "hand-fan",
  "lotus",
  "train",
  "banyan-tree",
];

export interface JodiCoreState {
  /** 48 symbol ids, two of each -- server-only secret, never sent whole to a client. */
  board: string[];
  /** True once a card's pair has been matched (permanently face-up from then on). */
  revealed: boolean[];
  /** Which player matched each card (for its open-pair color); null until revealed. */
  revealedBy: Array<1 | 2 | null>;
  /** Indices currently face-up this turn but not yet resolved (0, 1, or 2 entries). */
  open: number[];
  /** Epoch ms at which a pending mismatch auto-resolves (flip back + pass turn); null when nothing is pending. */
  pendingMismatchAt: number | null;
  /** [slot1 score, slot2 score]. */
  scores: [number, number];
  turnSlot: 1 | 2;
  pairsFound: number;
}

/** Fisher-Yates with an injectable RNG so tests can be deterministic. */
export function shuffleJodiBoard(symbols: readonly string[] = JODI_SYMBOLS, rng: () => number = Math.random): string[] {
  if (symbols.length !== JODI_PAIRS) {
    throw new Error(`JODI needs exactly ${JODI_PAIRS} symbols, got ${symbols.length}`);
  }
  const deck = symbols.flatMap((s) => [s, s]);
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

export function createJodiState(board: string[], firstTurnSlot: 1 | 2 = 1): JodiCoreState {
  if (board.length !== JODI_CARDS) {
    throw new Error(`JODI board must have exactly ${JODI_CARDS} cards, got ${board.length}`);
  }
  return {
    board,
    revealed: Array(JODI_CARDS).fill(false),
    revealedBy: Array(JODI_CARDS).fill(null),
    open: [],
    pendingMismatchAt: null,
    scores: [0, 0],
    turnSlot: firstTurnSlot,
    pairsFound: 0,
  };
}

export type JodiFlipOutcome = "opened_first" | "opened_second_match" | "opened_second_mismatch";

export type JodiFlipResult =
  | { ok: true; outcome: JodiFlipOutcome; state: JodiCoreState }
  | {
      ok: false;
      reason: "index_out_of_range" | "already_revealed" | "already_open" | "two_already_open" | "pending_mismatch";
    };

/**
 * Flips one card. The caller (engine layer) is responsible for checking it's
 * actually this player's turn -- this function only enforces the board-state
 * invariants that make sense independent of who's asking: no re-flipping a
 * matched card, no flipping a third card, and no flipping at all while a
 * mismatch is still pending resolution (covers "ignore extra taps while two
 * cards are open" from the spec).
 */
export function flipJodiCard(state: JodiCoreState, index: number, now: number): JodiFlipResult {
  if (index < 0 || index >= JODI_CARDS) return { ok: false, reason: "index_out_of_range" };
  if (state.pendingMismatchAt !== null) return { ok: false, reason: "pending_mismatch" };
  if (state.revealed[index]) return { ok: false, reason: "already_revealed" };
  if (state.open.includes(index)) return { ok: false, reason: "already_open" };
  if (state.open.length >= 2) return { ok: false, reason: "two_already_open" };

  if (state.open.length === 0) {
    return { ok: true, outcome: "opened_first", state: { ...state, open: [index] } };
  }

  const [firstIndex] = state.open;
  const isMatch = state.board[firstIndex] === state.board[index];

  if (isMatch) {
    const revealed = state.revealed.slice();
    const revealedBy = state.revealedBy.slice();
    revealed[firstIndex] = true;
    revealed[index] = true;
    revealedBy[firstIndex] = state.turnSlot;
    revealedBy[index] = state.turnSlot;
    const scores: [number, number] = [...state.scores];
    scores[state.turnSlot - 1] += 1;
    return {
      ok: true,
      outcome: "opened_second_match",
      state: {
        ...state,
        revealed,
        revealedBy,
        open: [],
        pendingMismatchAt: null,
        scores,
        pairsFound: state.pairsFound + 1,
        // turnSlot deliberately unchanged -- a match plays again.
      },
    };
  }

  return {
    ok: true,
    outcome: "opened_second_mismatch",
    state: { ...state, open: [firstIndex, index], pendingMismatchAt: now + JODI_MISMATCH_DELAY_MS },
  };
}

/**
 * Lazy resolution of a pending mismatch -- same no-cron spirit as every other
 * timer in this app (GARAM's melt/link expiry, Connect4's presence timeout):
 * recomputed from a stored timestamp on the next read/action, not a timer or
 * cron job. A no-op until `now` reaches `pendingMismatchAt`, so both players
 * keep seeing the two wrong cards until the ~1.2s window is actually up.
 */
export function resolveJodiMismatch(state: JodiCoreState, now: number): JodiCoreState {
  if (state.pendingMismatchAt === null || now < state.pendingMismatchAt) return state;
  return {
    ...state,
    open: [],
    pendingMismatchAt: null,
    turnSlot: state.turnSlot === 1 ? 2 : 1,
  };
}

export function isJodiMatchOver(state: JodiCoreState): boolean {
  return state.pairsFound >= JODI_PAIRS;
}

export type JodiOutcome = "p1" | "p2" | "draw";

/** Null until every pair is found; a draw at 12-12, otherwise whoever scored more. */
export function jodiOutcome(state: JodiCoreState): JodiOutcome | null {
  if (!isJodiMatchOver(state)) return null;
  if (state.scores[0] > state.scores[1]) return "p1";
  if (state.scores[1] > state.scores[0]) return "p2";
  return "draw";
}

/**
 * The 24h "stuck turn" rule: if the player whose turn it is hasn't moved in
 * `timeoutMs`, the other player wins -- but only once at least 5 pairs have
 * been found; before that the match is simply void (nobody wins). This is
 * Jodi's own abandonment rule, separate from Connect4's much shorter
 * online/offline presence timeout.
 */
export function jodiTurnTimeoutWinner(opts: {
  turnSlot: 1 | 2;
  pairsFound: number;
  elapsedMs: number;
  timeoutMs: number;
  minPairsForForfeit: number;
}): 1 | 2 | null {
  if (opts.elapsedMs < opts.timeoutMs) return null;
  if (opts.pairsFound < opts.minPairsForForfeit) return null;
  return opts.turnSlot === 1 ? 2 : 1;
}

/** A rematch is started by whoever did NOT start the match before it (spec: "the other player starts the rematch"). */
export function jodiRematchStarter(previousStarterSlot: 1 | 2): 1 | 2 {
  return previousStarterSlot === 1 ? 2 : 1;
}
