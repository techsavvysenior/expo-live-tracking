import { DEFAULT_FILTER, judgeFix, shouldSend, type FilterOptions, type LocationFix, type SendPolicy } from '@/lib/tracking/fixes';
import type { Sender, UploadQueue } from '@/lib/tracking/uploadQueue';

export interface PipelineStats {
  accepted: number;
  rejected: number;
  sent: number;
  lastAccepted: LocationFix | null;
  lastQueued: LocationFix | null;
}

export const EMPTY_STATS: PipelineStats = { accepted: 0, rejected: 0, sent: 0, lastAccepted: null, lastQueued: null };

/**
 * The OS can hand a background task a batch of fixes that were deferred for
 * a while, so the driver side accepts older fixes than the customer side.
 * They still belong in the trip history.
 */
export const DRIVER_FILTER: FilterOptions = { ...DEFAULT_FILTER, maxAgeMs: 10 * 60_000 };

export interface PipelineDeps {
  queue: UploadQueue;
  send: Sender;
  policy: SendPolicy;
  now?: number;
  filter?: FilterOptions;
}

/**
 * One step of the driver pipeline, shared by the background task and the
 * foreground watcher: filter raw fixes, throttle by the chosen send profile,
 * persist to the offline queue, then try to upload.
 *
 * Every point is queued before any network call, so a crash, a kill or a
 * dead zone loses nothing that was already accepted.
 */
export async function ingest(stats: PipelineStats, raw: LocationFix[], deps: PipelineDeps): Promise<PipelineStats> {
  const now = deps.now ?? Date.now();
  const next = { ...stats };

  // Batches are usually ordered, but nothing in either OS promises it.
  for (const fix of [...raw].sort((a, b) => a.timestamp - b.timestamp)) {
    const verdict = judgeFix(next.lastAccepted, fix, now, deps.filter ?? DRIVER_FILTER);
    if (verdict !== 'ok') {
      next.rejected += 1;
      continue;
    }
    next.accepted += 1;
    next.lastAccepted = fix;
    if (shouldSend(next.lastQueued, fix, deps.policy)) {
      deps.queue.enqueue(fix);
      next.lastQueued = fix;
    }
  }

  next.sent += await deps.queue.flush(deps.send, now);
  return next;
}
