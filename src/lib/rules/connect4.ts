export const C4_ROWS = 6;
export const C4_COLS = 7;

/** 0 = empty, 1/2 = which player's piece. */
export type C4Cell = 0 | 1 | 2;
export type C4Slot = 1 | 2;

export function emptyBoard(): C4Cell[][] {
  return Array.from({ length: C4_ROWS }, () => Array(C4_COLS).fill(0) as C4Cell[]);
}

/** Drops a piece into the lowest open row of `col`. Null if the column's full or out of range. */
export function dropPiece(board: C4Cell[][], col: number, slot: C4Slot): { board: C4Cell[][]; row: number } | null {
  if (col < 0 || col >= C4_COLS) return null;
  for (let row = C4_ROWS - 1; row >= 0; row--) {
    if (board[row][col] === 0) {
      const next = board.map((r) => r.slice());
      next[row][col] = slot;
      return { board: next, row };
    }
  }
  return null;
}

export function isBoardFull(board: C4Cell[][]): boolean {
  return board[0].every((cell) => cell !== 0);
}

const DIRECTIONS: Array<[number, number]> = [
  [0, 1], // horizontal
  [1, 0], // vertical
  [1, 1], // diagonal \
  [1, -1], // diagonal /
];

/** Checks whether the piece just placed at (row, col) completes 4 in a row in any direction. */
export function checkWinner(board: C4Cell[][], row: number, col: number, slot: C4Slot): boolean {
  for (const [dr, dc] of DIRECTIONS) {
    const count = 1 + countDirection(board, row, col, dr, dc, slot) + countDirection(board, row, col, -dr, -dc, slot);
    if (count >= 4) return true;
  }
  return false;
}

function countDirection(board: C4Cell[][], row: number, col: number, dr: number, dc: number, slot: C4Slot): number {
  let r = row + dr;
  let c = col + dc;
  let count = 0;
  while (r >= 0 && r < C4_ROWS && c >= 0 && c < C4_COLS && board[r][c] === slot) {
    count++;
    r += dr;
    c += dc;
  }
  return count;
}
