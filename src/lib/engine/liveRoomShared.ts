// Shared plumbing for both live-play room engines (Connect4's c4Rooms.ts and
// Jodi's jodiRooms.ts) -- the registry-on-globalThis trick and the
// retry-with-backoff save wrapper are identical in both, so they live here
// once instead of being copied. Each engine still keeps its own room shape,
// mutex/broadcast logic and game rules -- only this truly-shared plumbing
// moved.

/** Shared by every save queue in this app: 250ms, 1s, 3s, 8s before giving up. */
export const SAVE_RETRY_DELAYS_MS = [250, 1000, 3000, 8000];

/**
 * A `Map` keyed on `globalKey`, stored on `globalThis` rather than as a plain
 * module-level variable. Next's bundler gives API route handlers their own
 * webpack-loaded copy of a given module, separate from the copy `tsx` loads
 * directly for server.ts -- two separate `Map` instances would mean the
 * WebSocket path and the HTTP-fallback path could each think they're the
 * only writer for the same room. `globalThis` is the one thing every module
 * system in this single Node process actually shares.
 */
export function createRegistry<T>(globalKey: string): Map<string, T> {
  const g = globalThis as unknown as Record<string, Map<string, T> | undefined>;
  if (!g[globalKey]) g[globalKey] = new Map<string, T>();
  return g[globalKey]!;
}

/** Logged once per process from both entry points during verification, to prove they share one registry. */
export function registryInstanceIdFor(globalKey: string): string {
  const idKey = `${globalKey}InstanceId`;
  const g = globalThis as unknown as Record<string, string | undefined>;
  if (!g[idKey]) g[idKey] = Math.random().toString(36).slice(2);
  return g[idKey]!;
}

/**
 * Runs `save`, retrying on failure with the shared backoff schedule above.
 * `onPermanentFailure` is called (and the retry loop stops) only once every
 * attempt has been exhausted -- the caller decides how to log/report that.
 */
export async function saveWithRetry(save: () => Promise<void>, onPermanentFailure: (err: unknown) => void, attempt = 0): Promise<void> {
  try {
    await save();
  } catch (err) {
    if (attempt < SAVE_RETRY_DELAYS_MS.length) {
      await new Promise((resolve) => setTimeout(resolve, SAVE_RETRY_DELAYS_MS[attempt]));
      return saveWithRetry(save, onPermanentFailure, attempt + 1);
    }
    onPermanentFailure(err);
  }
}

/**
 * Chains one mutating task onto a room's mutex so moves/flips (and forfeits,
 * joins, etc.) that touch the same room's state apply strictly one at a time,
 * in order, even if two arrive in the same tick -- regardless of whether the
 * caller is the WebSocket handler or the HTTP fallback route. Returns the
 * task's own result promise and the new mutex value to store back on the room
 * (a version of the task that never rejects, so one failed task can't wedge
 * every task queued after it).
 */
export function chainMutex<T>(mutex: Promise<unknown>, fn: () => Promise<T>): { result: Promise<T>; next: Promise<unknown> } {
  const result = mutex.then(fn);
  const next = result.then(
    () => undefined,
    () => undefined,
  );
  return { result, next };
}
