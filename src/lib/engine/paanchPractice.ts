import { markGuess, isWordGuessed, PAANCH_WORD_LENGTH } from "@/lib/rules/paanch";
import { PAANCH_GUESS_WORDS } from "@/lib/words/paanchGuesses";
import { GARAM_CONFIG } from "@/lib/config";
import { pickPracticeWord } from "./paanch";
import { createRegistry } from "./liveRoomShared";
import type { PaanchGuessEntry } from "@/types/domain";

/**
 * Practice is solo and intentionally lightweight -- no live room, no points,
 * no DB persistence beyond the shared paanchWordHistory "don't repeat a word"
 * check. Session state lives only in this process's memory (lost on a
 * restart, which is an acceptable trade-off: a restart just means the next
 * guess starts a fresh practice word). Still goes through the registry-on-
 * globalThis helper for consistency with the rest of this app, in case a
 * future change ever adds a second entry point into this module.
 */

interface PracticeSession {
  secretWord: string;
  guesses: PaanchGuessEntry[];
  finished: boolean;
}

function sessions(): Map<string, PracticeSession> {
  return createRegistry<PracticeSession>("__garamPaanchPractice");
}

export interface PracticeView {
  guesses: PaanchGuessEntry[];
  finished: boolean;
  maxTries: number;
  /** Only populated once finished. */
  secretWord: string | null;
}

function toView(session: PracticeSession): PracticeView {
  return {
    guesses: session.guesses,
    finished: session.finished,
    maxTries: GARAM_CONFIG.paanch.maxTries,
    secretWord: session.finished ? session.secretWord : null,
  };
}

export async function startPracticeGame(userId: string): Promise<PracticeView> {
  const secretWord = await pickPracticeWord(userId);
  const session: PracticeSession = { secretWord, guesses: [], finished: false };
  sessions().set(userId, session);
  return toView(session);
}

export function getPracticeView(userId: string): PracticeView | null {
  const session = sessions().get(userId);
  return session ? toView(session) : null;
}

export type PracticeGuessResult = { ok: true; view: PracticeView } | { ok: false; reason: "no_session" | "already_finished" | "not_in_dictionary" };

const GUESS_WORD_SET = new Set(PAANCH_GUESS_WORDS);

export function submitPracticeGuess(userId: string, word: string): PracticeGuessResult {
  const session = sessions().get(userId);
  if (!session) return { ok: false, reason: "no_session" };
  if (session.finished) return { ok: false, reason: "already_finished" };

  const lower = word.toLowerCase();
  if (lower.length !== PAANCH_WORD_LENGTH || !GUESS_WORD_SET.has(lower)) return { ok: false, reason: "not_in_dictionary" };

  const marks = markGuess(session.secretWord, lower);
  session.guesses.push({ word: lower, marks });
  if (isWordGuessed(marks) || session.guesses.length >= GARAM_CONFIG.paanch.maxTries) {
    session.finished = true;
  }
  return { ok: true, view: toView(session) };
}
