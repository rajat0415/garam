import type { AtomicCollection } from "@/lib/db/atomicActions";

function matches(doc: Record<string, unknown>, filter: Record<string, unknown>): boolean {
  return Object.entries(filter).every(([key, expected]) => doc[key] === expected);
}

/**
 * In-memory stand-in for a MongoDB collection, used only to test the
 * check-and-set race logic in atomicActions.ts. findOneAndUpdate here is a
 * synchronous critical section guarded by an internal mutex so that
 * concurrent `await`-separated callers still observe atomic semantics,
 * mirroring what MongoDB itself guarantees per document.
 */
export class FakeCollection<T extends { _id: string }> implements AtomicCollection<T> {
  private docs: Map<string, T>;
  private queue: Promise<void> = Promise.resolve();

  constructor(seed: T[]) {
    this.docs = new Map(seed.map((d) => [d._id, d]));
  }

  findOneAndUpdate(
    filter: Record<string, unknown>,
    update: Record<string, unknown>,
  ): Promise<T | null> {
    // Serialize all operations through a single queue to emulate the
    // atomicity MongoDB gives per-document, even when callers race via
    // Promise.all with real async gaps.
    const run = this.queue.then(() => {
      for (const doc of this.docs.values()) {
        if (matches(doc as unknown as Record<string, unknown>, filter)) {
          const set = (update.$set ?? {}) as Record<string, unknown>;
          const updated = { ...doc, ...set } as T;
          this.docs.set(doc._id, updated);
          return updated;
        }
      }
      return null;
    });
    this.queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  get(id: string): T | undefined {
    return this.docs.get(id);
  }
}
