/**
 * Normalizes a free-text area name into a matching key so "Bandra West,
 * Mumbai" and "bandra west mumbai" land in the same group. Not true fuzzy
 * matching (no typo tolerance) -- just case/punctuation/whitespace folding.
 */
export function normalizeAreaKey(area: string): string {
  return area
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}
