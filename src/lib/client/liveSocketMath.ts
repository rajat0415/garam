// Shared by every live-room socket hook's ?debug=1 timing panel (useC4Socket,
// useJodiSocket): a rolling sample window plus median/p95 over it. Moved here
// once instead of being copied between the two hooks.

export const SAMPLE_WINDOW = 40;

export function pushSample(samples: number[], value: number): number[] {
  const next = [...samples, value];
  return next.length > SAMPLE_WINDOW ? next.slice(next.length - SAMPLE_WINDOW) : next;
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

export function percentile95(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(0.95 * sorted.length) - 1));
  return sorted[idx];
}
