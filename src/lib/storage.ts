import 'expo-sqlite/localStorage/install';

import type { LocationFix } from './tracking/fixes';
import type { QueueStorage } from './tracking/uploadQueue';

/** Small JSON store that survives app restarts and is readable from a background task. */
export const kv = {
  get<T>(key: string, fallback: T): T {
    try {
      const raw = localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : fallback;
    } catch {
      return fallback;
    }
  },
  set(key: string, value: unknown) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Storage full or unavailable: tracking keeps working from memory.
    }
  },
  remove(key: string) {
    try {
      localStorage.removeItem(key);
    } catch {
      // Ignore.
    }
  },
};

export const queueStorage = (tripId: string): QueueStorage => ({
  load: () => kv.get<LocationFix[]>(`waypoint.queue.${tripId}`, []),
  save: (points) => kv.set(`waypoint.queue.${tripId}`, points),
});
