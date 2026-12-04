import type { LocationObject } from 'expo-location';

import { driverBackend } from '@/lib/services';
import { kv, queueStorage } from '@/lib/storage';
import { SEND_PROFILES, type LocationFix, type SendProfile } from '@/lib/tracking/fixes';
import { UploadQueue } from '@/lib/tracking/uploadQueue';
import { EMPTY_STATS, ingest, type PipelineStats } from './pipeline';

export const LOCATION_TASK = 'waypoint-location-updates';

/**
 * The active delivery is kept on disk, not only in React state. On Android
 * the background task can run after the UI is gone, and it must know which
 * trip to report for, or stop.
 */
export interface ActiveSession {
  tripId: string;
  profile: SendProfile;
  startedAt: number;
}

const SESSION_KEY = 'waypoint.driver.session';
const statsKey = (tripId: string) => `waypoint.driver.stats.${tripId}`;

export const getActiveSession = () => kv.get<ActiveSession | null>(SESSION_KEY, null);
export const setActiveSession = (s: ActiveSession) => kv.set(SESSION_KEY, s);
export const clearActiveSession = () => kv.remove(SESSION_KEY);

export interface DriverSnapshot extends PipelineStats {
  queued: number;
  retryAt: number;
  lastError: string | null;
}

type Listener = (snapshot: DriverSnapshot) => void;
const listeners = new Set<Listener>();
const queues = new Map<string, UploadQueue>();
let chain: Promise<unknown> = Promise.resolve();
let lastError: string | null = null;

function queueFor(tripId: string) {
  let q = queues.get(tripId);
  if (!q) {
    q = new UploadQueue(queueStorage(tripId));
    queues.set(tripId, q);
  }
  return q;
}

export function snapshot(tripId: string): DriverSnapshot {
  const q = queueFor(tripId);
  return { ...kv.get<PipelineStats>(statsKey(tripId), EMPTY_STATS), queued: q.size, retryAt: q.retryAt, lastError };
}

/** UI subscription. Background batches show up live while the app is open. */
export function subscribe(listener: Listener) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/**
 * Entry point for every location source: the background task, the
 * foreground watcher and the demo simulator. Calls run one at a time, so a
 * timer flush and a task batch can never interleave.
 */
export function handleFixes(fixes: LocationFix[]): Promise<void> {
  const run = chain.then(async () => {
    const session = getActiveSession();
    if (!session) return;
    const tripId = session.tripId;
    const queue = queueFor(tripId);
    const send = async (points: LocationFix[]) => {
      try {
        await driverBackend.sendLocations(tripId, points);
        lastError = null;
      } catch (e) {
        lastError = (e as Error).message;
        throw e;
      }
    };
    const stats = await ingest(kv.get<PipelineStats>(statsKey(tripId), EMPTY_STATS), fixes, {
      queue,
      send,
      policy: SEND_PROFILES[session.profile],
    });
    kv.set(statsKey(tripId), stats);
    const snap = snapshot(tripId);
    listeners.forEach((l) => l(snap));
  });
  chain = run.catch(() => undefined);
  return run;
}

/** Retries queued points without a new fix, for example right after the network comes back. */
export const flushPending = () => handleFixes([]);

export const resetStats = (tripId: string) => kv.remove(statsKey(tripId));

export function fromLocationObject(l: LocationObject): LocationFix {
  return {
    latitude: l.coords.latitude,
    longitude: l.coords.longitude,
    // iOS and Android report null when unknown. Treat that as "not precise enough".
    accuracy: l.coords.accuracy ?? Number.POSITIVE_INFINITY,
    speed: l.coords.speed != null && l.coords.speed >= 0 ? l.coords.speed : null,
    heading: l.coords.heading != null && l.coords.heading >= 0 ? l.coords.heading : null,
    timestamp: l.timestamp,
  };
}
