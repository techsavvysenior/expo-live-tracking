import type { LocationFix } from './fixes';

export interface QueueStorage {
  load(): LocationFix[];
  save(points: LocationFix[]): void;
}

export interface QueueOptions {
  /** Points per request. */
  batchSize: number;
  /** Oldest points are dropped beyond this, so a long offline stretch cannot fill the disk. */
  maxQueued: number;
  /** Backoff after a failed upload: base * 2^attempt, capped, with full jitter. */
  baseDelayMs: number;
  maxDelayMs: number;
}

export const DEFAULT_QUEUE: QueueOptions = { batchSize: 50, maxQueued: 2_000, baseDelayMs: 1_000, maxDelayMs: 60_000 };

export type Sender = (points: LocationFix[]) => Promise<void>;

/**
 * Thrown by a sender when the server refused a batch for good (for example
 * the trip already ended). Retrying would fail forever, so the batch is dropped.
 */
export class RejectedBatchError extends Error {
  readonly name = 'RejectedBatchError';
}

/**
 * Offline-first upload queue for location points.
 *
 * Points are persisted before any network call, sent oldest first in
 * batches, and removed only after the server accepted them. A failure
 * keeps the batch and schedules the next attempt with exponential backoff
 * and jitter, so a fleet of drivers coming out of a tunnel does not hit the
 * server at the same instant. The server de-duplicates on (trip, time), so
 * re-sending a batch after a lost response is safe.
 */
export class UploadQueue {
  private points: LocationFix[];
  private attempt = 0;
  private nextAttemptAt = 0;
  private flushing: Promise<number> | null = null;

  constructor(
    private readonly storage: QueueStorage,
    private readonly opts: QueueOptions = DEFAULT_QUEUE,
    private readonly random: () => number = Math.random,
  ) {
    this.points = storage.load();
  }

  get size() {
    return this.points.length;
  }

  get retryAt() {
    return this.nextAttemptAt;
  }

  enqueue(fix: LocationFix) {
    this.points.push(fix);
    if (this.points.length > this.opts.maxQueued) this.points.splice(0, this.points.length - this.opts.maxQueued);
    this.storage.save(this.points);
  }

  /** Sends what it can. Returns how many points were delivered. Concurrent calls share one flush. */
  flush(send: Sender, now = Date.now()): Promise<number> {
    if (this.flushing) return this.flushing;
    if (now < this.nextAttemptAt || this.points.length === 0) return Promise.resolve(0);
    this.flushing = this.run(send, now).finally(() => {
      this.flushing = null;
    });
    return this.flushing;
  }

  private async run(send: Sender, now: number): Promise<number> {
    let delivered = 0;
    while (this.points.length) {
      const batch = this.points.slice(0, this.opts.batchSize);
      try {
        await send(batch);
      } catch (e) {
        if (e instanceof RejectedBatchError) {
          this.points.splice(0, batch.length);
          this.storage.save(this.points);
          continue;
        }
        this.attempt += 1;
        const cap = Math.min(this.opts.maxDelayMs, this.opts.baseDelayMs * 2 ** (this.attempt - 1));
        this.nextAttemptAt = now + Math.floor(this.random() * cap);
        return delivered;
      }
      // Remove exactly what was sent; new points may have been queued meanwhile.
      this.points.splice(0, batch.length);
      this.storage.save(this.points);
      delivered += batch.length;
      this.attempt = 0;
      this.nextAttemptAt = 0;
    }
    return delivered;
  }
}

export const memoryStorage = (initial: LocationFix[] = []): QueueStorage & { saved: LocationFix[] } => {
  const s = { saved: [...initial], load: () => [...s.saved], save: (p: LocationFix[]) => void (s.saved = [...p]) };
  return s;
};
