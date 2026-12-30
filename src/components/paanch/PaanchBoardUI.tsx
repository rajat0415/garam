"use client";

import { memo } from "react";
import type { PaanchMark } from "@/lib/rules/paanch";

export const PAANCH_WORD_LENGTH = 5;

const KEYBOARD_ROWS = ["qwertyuiop", "asdfghjkl", "zxcvbnm"];

/** Best-known status per letter, across every guess so far -- correct beats present beats absent. */
export function deriveLetterStatus(guesses: Array<{ word: string; marks: PaanchMark[] }>): Record<string, PaanchMark> {
  const rank: Record<PaanchMark, number> = { absent: 0, present: 1, correct: 2 };
  const status: Record<string, PaanchMark> = {};
  for (const g of guesses) {
    for (let i = 0; i < g.word.length; i++) {
      const letter = g.word[i];
      const mark = g.marks[i];
      if (!status[letter] || rank[mark] > rank[status[letter]]) status[letter] = mark;
    }
  }
  return status;
}

/**
 * A single tile -- deliberately NOT Wordle's green/yellow/grey. Correct is a
 * solid filled tile plus a filled dot; present is an outlined tile plus a
 * half-filled dot; absent is faded with no dot at all -- so the three states
 * read apart by shape/fill, not only by color.
 */
export const PaanchTile = memo(function PaanchTile({
  letter,
  mark,
  typed,
}: {
  letter: string;
  mark: PaanchMark | null;
  typed?: boolean;
}) {
  const markClass = mark === "correct" ? "paanch-tile-correct" : mark === "present" ? "paanch-tile-present" : mark === "absent" ? "paanch-tile-absent" : typed ? "paanch-tile-typed" : "paanch-tile-empty";
  return (
    <div className={`paanch-tile w-10 h-10 rounded-xl flex items-center justify-center relative shrink-0 ${markClass}`}>
      <span className="paanch-tile-letter uppercase">{letter}</span>
    </div>
  );
});

export function PaanchGuessRow({ word, marks }: { word: string; marks: PaanchMark[] }) {
  return (
    <div className="grid grid-cols-5 gap-1.5">
      {word.split("").map((letter, i) => (
        <PaanchTile key={i} letter={letter} mark={marks[i]} />
      ))}
    </div>
  );
}

export function PaanchTypingRow({ letters }: { letters: string }) {
  const cells = Array.from({ length: PAANCH_WORD_LENGTH }, (_, i) => letters[i] ?? "");
  return (
    <div className="grid grid-cols-5 gap-1.5">
      {cells.map((letter, i) => (
        <PaanchTile key={i} letter={letter} mark={null} typed={letter.length > 0} />
      ))}
    </div>
  );
}

export function PaanchEmptyRow() {
  return (
    <div className="grid grid-cols-5 gap-1.5">
      {Array.from({ length: PAANCH_WORD_LENGTH }, (_, i) => (
        <PaanchTile key={i} letter="" mark={null} />
      ))}
    </div>
  );
}

/** The player's own 6-row board: submitted guesses, the row currently being typed, then empty rows. */
export function PaanchOwnBoard({ guesses, typing, maxTries, finished }: { guesses: Array<{ word: string; marks: PaanchMark[] }>; typing: string; maxTries: number; finished: boolean }) {
  const rows: React.ReactNode[] = [];
  for (let i = 0; i < maxTries; i++) {
    if (i < guesses.length) {
      rows.push(<PaanchGuessRow key={i} word={guesses[i].word} marks={guesses[i].marks} />);
    } else if (i === guesses.length && !finished) {
      rows.push(<PaanchTypingRow key={i} letters={typing} />);
    } else {
      rows.push(<PaanchEmptyRow key={i} />);
    }
  }
  return <div className="paanch-card-shell rounded-[24px] p-3 flex flex-col gap-1.5 w-fit">{rows}</div>;
}

/** The opponent's mini board: marks and try-count only -- their letters never reach this view. */
export function PaanchMiniOpponentBoard({ guessMarks, maxTries }: { guessMarks: PaanchMark[][]; maxTries: number }) {
  const rows: React.ReactNode[] = [];
  for (let i = 0; i < maxTries; i++) {
    const marks = guessMarks[i];
    rows.push(
      <div className="grid grid-cols-5 gap-[3px]" key={i}>
        {Array.from({ length: PAANCH_WORD_LENGTH }, (_, j) => {
          const mark = marks ? marks[j] : null;
          const markClass = mark === "correct" ? "paanch-mini-correct" : mark === "present" ? "paanch-mini-present" : mark === "absent" ? "paanch-mini-absent" : "paanch-mini-empty";
          return <div key={j} className={`paanch-mini-tile rounded-[3px] ${markClass}`} />;
        })}
      </div>,
    );
  }
  return <div className="flex flex-col gap-[3px]">{rows}</div>;
}

export function PaanchKeyboard({
  onKey,
  onEnter,
  onBackspace,
  letterStatus,
  disabled,
}: {
  onKey: (letter: string) => void;
  onEnter: () => void;
  onBackspace: () => void;
  letterStatus: Record<string, PaanchMark>;
  disabled: boolean;
}) {
  return (
    <div className="flex flex-col gap-1.5 w-full max-w-[340px]">
      {KEYBOARD_ROWS.map((row, i) => (
        <div key={i} className="flex justify-center gap-1">
          {i === 2 && (
            <button onClick={onEnter} disabled={disabled} className="paanch-key paanch-key-wide rounded-lg flex items-center justify-center uppercase disabled:opacity-50">
              Enter
            </button>
          )}
          {row.split("").map((letter) => {
            const mark = letterStatus[letter];
            const markClass = mark === "correct" ? "paanch-key-correct" : mark === "present" ? "paanch-key-present" : mark === "absent" ? "paanch-key-absent" : "";
            return (
              <button key={letter} onClick={() => onKey(letter)} disabled={disabled} className={`paanch-key rounded-lg flex items-center justify-center uppercase disabled:opacity-50 ${markClass}`}>
                {letter}
              </button>
            );
          })}
          {i === 2 && (
            <button onClick={onBackspace} disabled={disabled} aria-label="Backspace" className="paanch-key paanch-key-wide rounded-lg flex items-center justify-center disabled:opacity-50">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                backspace
              </span>
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
