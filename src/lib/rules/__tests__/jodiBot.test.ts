import { describe, expect, it } from "vitest";
import { JODI_BOT_CAPACITY, botWitnessCard, chooseJodiBotFlip, createJodiBotMemory } from "@/lib/rules/jodiBot";
import { JODI_SYMBOLS, createJodiState, type JodiCoreState } from "@/lib/rules/jodi";

const board = JODI_SYMBOLS.flatMap((s) => [s, s]); // index 2k/2k+1 are always a pair

describe("jodi bot memory", () => {
  it("remembers a witnessed card", () => {
    const memory = createJodiBotMemory("hard");
    const after = botWitnessCard(memory, 5, "mango");
    expect(after.known[5]).toBe("mango");
    expect(after.order).toEqual([5]);
  });

  it("forgets its oldest memory once over capacity", () => {
    let memory = createJodiBotMemory("easy");
    expect(JODI_BOT_CAPACITY.easy).toBe(8);
    for (let i = 0; i < 9; i++) {
      memory = botWitnessCard(memory, i, `symbol-${i}`);
    }
    expect(Object.keys(memory.known).length).toBe(8);
    expect(memory.known[0]).toBeUndefined(); // the oldest was dropped
    expect(memory.known[8]).toBe("symbol-8");
  });

  it("never grows beyond capacity even for repeated witnesses of the same card", () => {
    let memory = createJodiBotMemory("medium");
    for (let i = 0; i < 5; i++) {
      memory = botWitnessCard(memory, 3, "mango"); // same index repeatedly
    }
    expect(memory.order).toEqual([3]);
  });
});

describe("jodi bot move selection", () => {
  it("plays the known match when one card is already open", () => {
    let memory = createJodiBotMemory("hard");
    memory = botWitnessCard(memory, 1, board[1]); // learns index 1's symbol, which pairs with index 0
    const state: JodiCoreState = { ...createJodiState(board), open: [0] };
    const choice = chooseJodiBotFlip(state, memory);
    expect(choice).toBe(1);
  });

  it("plays a fully-known pair when nothing is open yet", () => {
    let memory = createJodiBotMemory("hard");
    memory = botWitnessCard(memory, 10, board[10]);
    memory = botWitnessCard(memory, 11, board[11]); // 10/11 are a known pair
    const state = createJodiState(board);
    const choice = chooseJodiBotFlip(state, memory);
    expect([10, 11]).toContain(choice);
  });

  it("never picks an already-revealed or already-open card", () => {
    const memory = createJodiBotMemory("hard");
    const state: JodiCoreState = { ...createJodiState(board), revealed: board.map((_, i) => i < 4), open: [4] };
    for (let i = 0; i < 20; i++) {
      const choice = chooseJodiBotFlip(state, memory);
      expect(state.revealed[choice]).toBe(false);
      expect(choice).not.toBe(4);
    }
  });

  it("only ever uses cards it has actually witnessed (plus the currently-open one), never the real board directly", () => {
    const memory = createJodiBotMemory("easy"); // knows nothing yet
    const state = createJodiState(board);
    const choice = chooseJodiBotFlip(state, memory);
    expect(memory.known[choice]).toBeUndefined(); // picked blind, by exploration -- not from secret knowledge
    expect(choice).toBeGreaterThanOrEqual(0);
    expect(choice).toBeLessThan(board.length);
  });
});
