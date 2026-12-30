// PAANCH ("five" in Hindi): a live 1-on-1 race to guess a shared secret
// 5-letter word. Pure, DB-free word-marking/selection rules -- no API, no
// React here (mirrors rules/jodi.ts's style). See CLAUDE.md's Paanch section
// for the live-room design this plugs into.

import { istDateParts } from "./quietHours";
import { istDayKey } from "./streak";

export const PAANCH_WORD_LENGTH = 5;

export type PaanchMark = "correct" | "present" | "absent";

/**
 * Marks a guess against the secret word, two passes: exact-position matches
 * first (consuming that letter from a per-letter remaining-count map seeded
 * from the secret), then a left-to-right scan marking "present" only while
 * the guessed letter still has remaining count, else "absent". Handles
 * repeated letters correctly -- see the spec's worked examples in
 * rules/__tests__/paanch.test.ts (APPLE/PAPER, ROBOT/FLOOR, TIGER/EERIE).
 */
export function markGuess(secret: string, guess: string): PaanchMark[] {
  const s = secret.toLowerCase();
  const g = guess.toLowerCase();
  if (s.length !== PAANCH_WORD_LENGTH || g.length !== PAANCH_WORD_LENGTH) {
    throw new Error(`markGuess needs ${PAANCH_WORD_LENGTH}-letter words`);
  }

  const marks: PaanchMark[] = new Array(PAANCH_WORD_LENGTH).fill("absent");
  const remaining = new Map<string, number>();
  for (const ch of s) remaining.set(ch, (remaining.get(ch) ?? 0) + 1);

  for (let i = 0; i < PAANCH_WORD_LENGTH; i++) {
    if (g[i] === s[i]) {
      marks[i] = "correct";
      remaining.set(g[i], remaining.get(g[i])! - 1);
    }
  }
  for (let i = 0; i < PAANCH_WORD_LENGTH; i++) {
    if (marks[i] === "correct") continue;
    const left = remaining.get(g[i]) ?? 0;
    if (left > 0) {
      marks[i] = "present";
      remaining.set(g[i], left - 1);
    }
  }
  return marks;
}

export function isWordGuessed(marks: PaanchMark[]): boolean {
  return marks.every((m) => m === "correct");
}

/**
 * Picks a secret word for 1 (practice) or 2 (a match) accounts: a word none
 * of them have ever played wins first (secure-random pick, via the
 * injectable `rng`); if every candidate has been played by at least one of
 * them, the word with the oldest "most recent play by whoever saw it more
 * recently" wins instead -- `max(lastPlayedAt per account, 0 if never)`,
 * minimized. This naturally satisfies "pick the one both played longest
 * ago" for a match and degrades correctly to the 1-account practice case.
 */
export function pickSecretWord(
  candidates: readonly string[],
  history: ReadonlyMap<string, ReadonlyMap<string, number>>,
  userIds: readonly string[],
  rng: () => number = Math.random,
): string {
  if (candidates.length === 0) throw new Error("pickSecretWord needs at least one candidate");

  const neverPlayedByAny = candidates.filter((word) => !userIds.some((userId) => history.get(userId)?.has(word)));
  if (neverPlayedByAny.length > 0) {
    return neverPlayedByAny[Math.floor(rng() * neverPlayedByAny.length)];
  }

  let best: string = candidates[0];
  let bestScore = Infinity;
  for (const word of candidates) {
    const score = Math.max(...userIds.map((userId) => history.get(userId)?.get(word) ?? 0));
    if (score < bestScore) {
      bestScore = score;
      best = word;
    }
  }
  return best;
}

/** Spec's tries-used -> points table for the daily word; index 0 is a win on the 1st try. `null` means failed all attempts. */
export function paanchDailyPoints(triesUsed: number | null, table: readonly number[]): number {
  if (triesUsed === null) return 0;
  const idx = triesUsed - 1;
  if (idx < 0 || idx >= table.length) throw new Error(`triesUsed out of range: ${triesUsed}`);
  return table[idx];
}

const IST_EPOCH_MIDNIGHT_UTC_MS = Date.UTC(1970, 0, 1) - 5.5 * 60 * 60 * 1000;

/** Deterministic day index into the daily word pool: Asia/Kolkata calendar day count, so "no repeats until the list runs out" needs no DB counter. */
export function paanchDailyIndexFor(date: Date, poolSize: number): number {
  const { year, month, day } = istDateParts(date);
  const istMidnightTodayUtcMs = Date.UTC(year, month, day, 0, 0, 0, 0) - 5.5 * 60 * 60 * 1000;
  const daysSinceEpoch = Math.round((istMidnightTodayUtcMs - IST_EPOCH_MIDNIGHT_UTC_MS) / (24 * 60 * 60 * 1000));
  return ((daysSinceEpoch % poolSize) + poolSize) % poolSize;
}

/** `YYYY-MM-DD` in Asia/Kolkata -- the daily mode's one-play-per-day key (same as streak.ts's istDayKey). */
export function paanchDateKey(date: Date): string {
  return istDayKey(date);
}
