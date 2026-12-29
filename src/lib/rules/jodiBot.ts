// Jodi computer opponent: pure functions only, same spirit as jodi.ts. The
// bot is never handed the real board -- it only ever acts on a JodiBotMemory
// built up, card by card, from flips it has actually witnessed (its own and
// the human's). Difficulty is purely how much of that it's allowed to keep.

import type { JodiCoreState } from "./jodi";
import type { JodiBotDifficulty, JodiBotMemory } from "@/types/domain";

/** How many previously-shown cards the bot can still recall, by difficulty. */
export const JODI_BOT_CAPACITY: Record<JodiBotDifficulty, number> = {
  easy: 8,
  medium: 20,
  hard: 48, // the whole board -- effectively perfect memory
};

export function createJodiBotMemory(difficulty: JodiBotDifficulty): JodiBotMemory {
  return { known: {}, order: [], capacity: JODI_BOT_CAPACITY[difficulty] };
}

/** Records that the bot has seen `index` turn out to be `symbol`, forgetting its oldest memory first once over capacity. */
export function botWitnessCard(memory: JodiBotMemory, index: number, symbol: string): JodiBotMemory {
  if (memory.known[index] !== undefined) return memory;
  const known = { ...memory.known, [index]: symbol };
  const order = [...memory.order, index];
  while (order.length > memory.capacity) {
    const dropped = order.shift();
    if (dropped !== undefined) delete known[dropped];
  }
  return { known, order, capacity: memory.capacity };
}

/**
 * Picks the bot's next flip, using only `memory` (never `state.board`
 * directly) plus whatever is already face-up on the table (which, like for
 * any player, is simply visible):
 * 1. If one card is already open this turn, play its known match if
 *    remembered; otherwise explore a fresh card.
 * 2. Otherwise, play a remembered pair if one is fully known.
 * 3. Otherwise, explore: prefer a card never seen before, so memory grows.
 */
export function chooseJodiBotFlip(state: JodiCoreState, memory: JodiBotMemory): number {
  const closedIndices = state.board.map((_, i) => i).filter((i) => !state.revealed[i] && !state.open.includes(i));

  if (state.open.length === 1) {
    const openIndex = state.open[0];
    const openSymbol = state.board[openIndex]; // the open card is visible to everyone, bot included
    const known = Object.entries(memory.known).find(
      ([idxStr, sym]) => sym === openSymbol && !state.revealed[Number(idxStr)] && Number(idxStr) !== openIndex,
    );
    if (known) return Number(known[0]);
    return pickExploration(closedIndices, memory);
  }

  const bySymbol = new Map<string, number[]>();
  for (const idxStr of Object.keys(memory.known)) {
    const idx = Number(idxStr);
    if (state.revealed[idx] || !closedIndices.includes(idx)) continue;
    const sym = memory.known[idx];
    const bucket = bySymbol.get(sym) ?? [];
    bucket.push(idx);
    bySymbol.set(sym, bucket);
  }
  for (const bucket of bySymbol.values()) {
    if (bucket.length >= 2) return bucket[0];
  }

  return pickExploration(closedIndices, memory);
}

function pickExploration(closedIndices: number[], memory: JodiBotMemory): number {
  const unknown = closedIndices.filter((i) => memory.known[i] === undefined);
  const pool = unknown.length > 0 ? unknown : closedIndices;
  return pool[Math.floor(Math.random() * pool.length)];
}
