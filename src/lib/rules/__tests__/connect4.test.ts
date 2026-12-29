import { describe, expect, it } from "vitest";
import { checkWinner, dropPiece, emptyBoard, isBoardFull, C4_COLS, C4_ROWS, type C4Cell } from "@/lib/rules/connect4";

describe("connect4 board", () => {
  it("starts empty with the right dimensions", () => {
    const board = emptyBoard();
    expect(board.length).toBe(C4_ROWS);
    expect(board[0].length).toBe(C4_COLS);
    expect(board.flat().every((c) => c === 0)).toBe(true);
  });

  it("drops a piece into the lowest open row of a column", () => {
    const board = emptyBoard();
    const first = dropPiece(board, 3, 1);
    expect(first?.row).toBe(C4_ROWS - 1);
    const second = dropPiece(first!.board, 3, 2);
    expect(second?.row).toBe(C4_ROWS - 2);
  });

  it("rejects a drop into a full column", () => {
    let board = emptyBoard();
    for (let i = 0; i < C4_ROWS; i++) {
      board = dropPiece(board, 0, 1)!.board;
    }
    expect(dropPiece(board, 0, 2)).toBeNull();
  });

  it("rejects an out-of-range column", () => {
    expect(dropPiece(emptyBoard(), -1, 1)).toBeNull();
    expect(dropPiece(emptyBoard(), C4_COLS, 1)).toBeNull();
  });
});

function place(board: C4Cell[][], col: number, slot: 1 | 2) {
  const result = dropPiece(board, col, slot)!;
  return { board: result.board, row: result.row };
}

describe("connect4 win detection", () => {
  it("detects a horizontal win", () => {
    let board = emptyBoard();
    let last;
    for (const col of [0, 1, 2, 3]) {
      last = place(board, col, 1);
      board = last.board;
    }
    expect(checkWinner(board, last!.row, 3, 1)).toBe(true);
  });

  it("detects a vertical win", () => {
    let board = emptyBoard();
    let last;
    for (let i = 0; i < 4; i++) {
      last = place(board, 2, 1);
      board = last.board;
    }
    expect(checkWinner(board, last!.row, 2, 1)).toBe(true);
  });

  it("detects a diagonal win", () => {
    // Stack filler pieces so col1 has 1 piece below the diagonal piece, col2 has 2, col3 has 3.
    let board = emptyBoard();
    board = place(board, 0, 1).board; // anchor bottom-left of the diagonal
    board = place(board, 1, 2).board;
    board = place(board, 1, 1).board;
    board = place(board, 2, 2).board;
    board = place(board, 2, 2).board;
    board = place(board, 2, 1).board;
    board = place(board, 3, 2).board;
    board = place(board, 3, 2).board;
    board = place(board, 3, 2).board;
    const last = place(board, 3, 1);
    board = last.board;
    expect(checkWinner(board, last.row, 3, 1)).toBe(true);
  });

  it("does not report a win for 3 in a row", () => {
    let board = emptyBoard();
    let last;
    for (const col of [0, 1, 2]) {
      last = place(board, col, 1);
      board = last.board;
    }
    expect(checkWinner(board, last!.row, 2, 1)).toBe(false);
  });

  it("detects a full board as a draw candidate", () => {
    let board = emptyBoard();
    expect(isBoardFull(board)).toBe(false);
    for (let col = 0; col < C4_COLS; col++) {
      for (let row = 0; row < C4_ROWS; row++) {
        board = place(board, col, ((row + col) % 2 === 0 ? 1 : 2) as 1 | 2).board;
      }
    }
    expect(isBoardFull(board)).toBe(true);
  });
});
