import { markGuess, isWordGuessed, paanchDateKey, PAANCH_WORD_LENGTH } from "@/lib/rules/paanch";
import { PAANCH_GUESS_WORDS } from "@/lib/words/paanchGuesses";
import { GARAM_CONFIG } from "@/lib/config";
import { dailyWordFor, getTodaysDailyPlay, recordDailyPlay } from "./paanch";
import { createRegistry } from "./liveRoomShared";
import type { PaanchGuessEntry } from "@/types/domain";

/**
 * Daily mode's in-progress state (today's guesses-so-far, before the attempt
 * is finished) lives only in process memory, same trade-off as practice --
 * the one-play-per-day *rule* itself is enforced durably, by the unique
 * index on paanchDailyPlays (userId, dateKey), not by this in-memory state.
 */

interface DailySession {
  dateKey: string;
  guesses: PaanchGuessEntry[];
  finished: boolean;
}

function sessions(): Map<string, DailySession> {
  return createRegistry<DailySession>("__garamPaanchDailySessions");
}

export interface DailyView {
  guesses: PaanchGuessEntry[];
  finished: boolean;
  alreadyPlayedToday: boolean;
  maxTries: number;
  secretWord: string | null;
}

async function toView(userId: string, session: DailySession | undefined, now: Date): Promise<DailyView> {
  const existingPlay = await getTodaysDailyPlay(userId, now);
  if (existingPlay) {
    return {
      guesses: existingPlay.guesses,
      finished: true,
      alreadyPlayedToday: true,
      maxTries: GARAM_CONFIG.paanch.maxTries,
      secretWord: dailyWordFor(now),
    };
  }
  if (!session) {
    return { guesses: [], finished: false, alreadyPlayedToday: false, maxTries: GARAM_CONFIG.paanch.maxTries, secretWord: null };
  }
  return {
    guesses: session.guesses,
    finished: session.finished,
    alreadyPlayedToday: session.finished,
    maxTries: GARAM_CONFIG.paanch.maxTries,
    secretWord: session.finished ? dailyWordFor(now) : null,
  };
}

export async function getDailyView(userId: string, now = new Date()): Promise<DailyView> {
  return toView(userId, sessions().get(userId), now);
}

const GUESS_WORD_SET = new Set(PAANCH_GUESS_WORDS);

export type DailyGuessResult = { ok: true; view: DailyView } | { ok: false; reason: "already_played" | "already_finished" | "not_in_dictionary" };

export async function submitDailyGuess(userId: string, word: string, now = new Date()): Promise<DailyGuessResult> {
  const existingPlay = await getTodaysDailyPlay(userId, now);
  if (existingPlay) return { ok: false, reason: "already_played" };

  const dateKey = paanchDateKey(now);
  let session = sessions().get(userId);
  if (!session || session.dateKey !== dateKey) {
    session = { dateKey, guesses: [], finished: false };
    sessions().set(userId, session);
  }
  if (session.finished) return { ok: false, reason: "already_finished" };

  const lower = word.toLowerCase();
  if (lower.length !== PAANCH_WORD_LENGTH || !GUESS_WORD_SET.has(lower)) return { ok: false, reason: "not_in_dictionary" };

  const secretWord = dailyWordFor(now);
  const marks = markGuess(secretWord, lower);
  session.guesses.push({ word: lower, marks });
  const won = isWordGuessed(marks);
  if (won || session.guesses.length >= GARAM_CONFIG.paanch.maxTries) {
    session.finished = true;
    const result = await recordDailyPlay({ userId, guesses: session.guesses, wonOnTry: won ? session.guesses.length : null });
    if (!result.ok) return { ok: false, reason: "already_played" };
  }

  return { ok: true, view: await toView(userId, session, now) };
}
