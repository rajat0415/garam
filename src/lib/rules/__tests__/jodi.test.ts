import { describe, expect, it } from "vitest";
import {
  JODI_CARDS,
  JODI_PAIRS,
  JODI_SYMBOLS,
  createJodiState,
  flipJodiCard,
  isJodiMatchOver,
  jodiOutcome,
  jodiRematchStarter,
  jodiTurnTimeoutWinner,
  resolveJodiMismatch,
  shuffleJodiBoard,
  type JodiCoreState,
} from "@/lib/rules/jodi";

describe("jodi board shuffle", () => {
  it("always produces exactly 24 pairs (48 cards)", () => {
    const board = shuffleJodiBoard();
    expect(board.length).toBe(JODI_CARDS);
    const counts = new Map<string, number>();
    for (const symbol of board) counts.set(symbol, (counts.get(symbol) ?? 0) + 1);
    expect(counts.size).toBe(JODI_PAIRS);
    for (const count of counts.values()) expect(count).toBe(2);
  });

  it("rejects a symbol list that isn't exactly 24 symbols", () => {
    expect(() => shuffleJodiBoard(JODI_SYMBOLS.slice(0, 23))).toThrow();
  });

  it("actually shuffles (not always the identity order)", () => {
    // Deterministic RNG sequence that is not all-zero, so Fisher-Yates swaps happen.
    let seed = 1;
    const rng = () => {
      seed = (seed * 48271) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    const identity = JODI_SYMBOLS.flatMap((s) => [s, s]);
    const shuffled = shuffleJodiBoard(JODI_SYMBOLS, rng);
    expect(shuffled).not.toEqual(identity);
    expect(shuffled.length).toBe(identity.length);
  });
});

/** Finds the index of the other half of `index`'s pair, excluding `index` itself. */
function partnerOf(board: string[], index: number): number {
  const symbol = board[index];
  return board.findIndex((s, i) => i !== index && s === symbol);
}

describe("jodi flip rules", () => {
  it("opens the first card without resolving anything", () => {
    const board = shuffleJodiBoard();
    const state = createJodiState(board);
    const result = flipJodiCard(state, 0, 0);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.outcome).toBe("opened_first");
    expect(result.state.open).toEqual([0]);
    expect(result.state.turnSlot).toBe(1);
  });

  it("a matching second flip scores a point and lets the same player go again", () => {
    const board = shuffleJodiBoard();
    const partner = partnerOf(board, 0);
    let state = createJodiState(board);
    state = (flipJodiCard(state, 0, 0) as { ok: true; state: JodiCoreState }).state;
    const second = flipJodiCard(state, partner, 10);
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.outcome).toBe("opened_second_match");
    expect(second.state.scores[0]).toBe(1);
    expect(second.state.turnSlot).toBe(1); // plays again
    expect(second.state.pairsFound).toBe(1);
    expect(second.state.revealed[0]).toBe(true);
    expect(second.state.revealed[partner]).toBe(true);
    expect(second.state.revealedBy[0]).toBe(1);
  });

  it("a non-matching second flip stays open (pending) until resolved, and the turn hasn't passed yet", () => {
    const board = shuffleJodiBoard();
    const partner = partnerOf(board, 0);
    // Pick a second card that is NOT 0's partner, to force a mismatch.
    const mismatchIndex = board.findIndex((_, i) => i !== 0 && i !== partner);
    let state = createJodiState(board);
    state = (flipJodiCard(state, 0, 0) as { ok: true; state: JodiCoreState }).state;
    const second = flipJodiCard(state, mismatchIndex, 100);
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.outcome).toBe("opened_second_mismatch");
    expect(second.state.pendingMismatchAt).toBe(100 + 1200);
    expect(second.state.turnSlot).toBe(1); // not passed yet -- still pending
    expect(second.state.open).toEqual([0, mismatchIndex]);
  });

  it("ignores extra taps while two cards are open (pending mismatch)", () => {
    const board = shuffleJodiBoard();
    const partner = partnerOf(board, 0);
    const mismatchIndex = board.findIndex((_, i) => i !== 0 && i !== partner);
    let state = createJodiState(board);
    state = (flipJodiCard(state, 0, 0) as { ok: true; state: JodiCoreState }).state;
    state = (flipJodiCard(state, mismatchIndex, 0) as { ok: true; state: JodiCoreState }).state;
    const extraTap = flipJodiCard(state, partner, 50);
    expect(extraTap.ok).toBe(false);
    if (extraTap.ok) return;
    expect(extraTap.reason).toBe("pending_mismatch");
  });

  it("rejects flipping an already-revealed card and a third card", () => {
    const board = shuffleJodiBoard();
    const partner = partnerOf(board, 0);
    let state = createJodiState(board);
    state = (flipJodiCard(state, 0, 0) as { ok: true; state: JodiCoreState }).state;
    state = (flipJodiCard(state, partner, 10) as { ok: true; state: JodiCoreState }).state; // matched
    const reflip = flipJodiCard(state, 0, 20);
    expect(reflip.ok).toBe(false);
    if (!reflip.ok) expect(reflip.reason).toBe("already_revealed");
  });

  it("resolveJodiMismatch is a no-op before the delay elapses, and flips back + passes turn after", () => {
    const board = shuffleJodiBoard();
    const partner = partnerOf(board, 0);
    const mismatchIndex = board.findIndex((_, i) => i !== 0 && i !== partner);
    let state = createJodiState(board);
    state = (flipJodiCard(state, 0, 0) as { ok: true; state: JodiCoreState }).state;
    state = (flipJodiCard(state, mismatchIndex, 0) as { ok: true; state: JodiCoreState }).state;

    const tooSoon = resolveJodiMismatch(state, 500);
    expect(tooSoon).toBe(state); // same reference: literal no-op
    expect(tooSoon.turnSlot).toBe(1);

    const resolved = resolveJodiMismatch(state, 1200);
    expect(resolved.open).toEqual([]);
    expect(resolved.pendingMismatchAt).toBeNull();
    expect(resolved.turnSlot).toBe(2); // passed
  });
});

describe("jodi match completion", () => {
  function playFullMatch(): JodiCoreState {
    // Every pair is adjacent (index 2k / 2k+1); flipping them in order means
    // slot 1 matches every single pair and plays again each time, sweeping
    // the whole match 24-0 -- deterministic and easy to assert on.
    const board = JODI_SYMBOLS.flatMap((s) => [s, s]);
    let state = createJodiState(board);
    for (let pair = 0; pair < JODI_PAIRS; pair++) {
      const a = pair * 2;
      const b = pair * 2 + 1;
      state = (flipJodiCard(state, a, pair * 10000) as { ok: true; state: JodiCoreState }).state;
      const after = flipJodiCard(state, b, pair * 10000 + 1);
      if (!after.ok) throw new Error("unexpected flip failure in test helper");
      state = after.state;
    }
    return state;
  }

  it("final score always sums to 24 and ends the match", () => {
    const state = playFullMatch();
    expect(state.scores[0] + state.scores[1]).toBe(JODI_PAIRS);
    expect(isJodiMatchOver(state)).toBe(true);
  });

  it("declares the higher scorer the winner", () => {
    const state = playFullMatch();
    // Every match in this helper is scored by whoever's turn it is, and
    // matches always let the same player go again, so slot 1 sweeps all 24.
    expect(jodiOutcome(state)).toBe("p1");
    expect(state.scores).toEqual([24, 0]);
  });

  it("is not over, and has no outcome, before all 24 pairs are found", () => {
    const board = JODI_SYMBOLS.flatMap((s) => [s, s]);
    const state = createJodiState(board);
    expect(isJodiMatchOver(state)).toBe(false);
    expect(jodiOutcome(state)).toBeNull();
  });

  it("reports a draw at 12-12", () => {
    const board = JODI_SYMBOLS.flatMap((s) => [s, s]);
    let state = createJodiState(board);
    for (let pair = 0; pair < JODI_PAIRS; pair++) {
      const a = pair * 2;
      const b = pair * 2 + 1;
      state = (flipJodiCard(state, a, 0) as { ok: true; state: JodiCoreState }).state;
      const after = flipJodiCard(state, b, 0);
      if (!after.ok) throw new Error("unexpected flip failure in test helper");
      state = after.state;
      // Force alternation to 12-12 by swapping turnSlot by hand after every
      // match (a match normally plays again -- here we simulate both players
      // being perfect so possession alternates pair-by-pair instead).
      state = { ...state, turnSlot: state.turnSlot === 1 ? 2 : 1 };
    }
    expect(state.scores).toEqual([12, 12]);
    expect(jodiOutcome(state)).toBe("draw");
  });
});

describe("jodi 24h turn-timeout rule", () => {
  const timeoutMs = 24 * 60 * 60 * 1000;

  it("does nothing before the timeout elapses", () => {
    expect(
      jodiTurnTimeoutWinner({ turnSlot: 1, pairsFound: 10, elapsedMs: timeoutMs - 1, timeoutMs, minPairsForForfeit: 5 }),
    ).toBeNull();
  });

  it("voids the match (no winner) if fewer than the minimum pairs were found", () => {
    expect(
      jodiTurnTimeoutWinner({ turnSlot: 1, pairsFound: 4, elapsedMs: timeoutMs, timeoutMs, minPairsForForfeit: 5 }),
    ).toBeNull();
  });

  it("awards the win to the other player once the threshold is met", () => {
    expect(
      jodiTurnTimeoutWinner({ turnSlot: 1, pairsFound: 5, elapsedMs: timeoutMs, timeoutMs, minPairsForForfeit: 5 }),
    ).toBe(2);
    expect(
      jodiTurnTimeoutWinner({ turnSlot: 2, pairsFound: 20, elapsedMs: timeoutMs + 1000, timeoutMs, minPairsForForfeit: 5 }),
    ).toBe(1);
  });
});

describe("jodi rematch starter", () => {
  it("alternates from whoever started the previous match", () => {
    expect(jodiRematchStarter(1)).toBe(2);
    expect(jodiRematchStarter(2)).toBe(1);
  });
});
