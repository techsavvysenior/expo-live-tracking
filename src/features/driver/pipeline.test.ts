import { destination } from '@/lib/geo/geo';
import { SEND_PROFILES, type LocationFix } from '@/lib/tracking/fixes';
import { memoryStorage, UploadQueue } from '@/lib/tracking/uploadQueue';
import { EMPTY_STATS, ingest } from './pipeline';

const START = { latitude: 40.75, longitude: -73.99 };
const T0 = 1_800_000_000_000;

/** A fix `meters` north of START, `seconds` after T0. */
const fix = (seconds: number, meters: number, accuracy = 5): LocationFix => ({
  ...destination(START, 0, meters),
  accuracy,
  timestamp: T0 + seconds * 1000,
});

const setup = () => {
  const storage = memoryStorage();
  const queue = new UploadQueue(storage, { batchSize: 50, maxQueued: 100, baseDelayMs: 10_000, maxDelayMs: 60_000 }, () => 0.5);
  const sent: LocationFix[][] = [];
  let online = true;
  const send = jest.fn(async (points: LocationFix[]) => {
    if (!online) throw new Error('offline');
    sent.push(points);
  });
  return { storage, queue, sent, send, goOffline: () => (online = false), goOnline: () => (online = true) };
};

describe('driver pipeline', () => {
  it('filters bad fixes, throttles by profile and uploads the rest', async () => {
    const { queue, send, sent } = setup();
    const raw = [
      fix(0, 0),
      fix(1, 8), // too soon for the balanced profile
      fix(2, 16, 900), // Wi-Fi fallback, rejected
      fix(6, 60), // far enough and late enough
      fix(7, 2_000), // impossible jump
    ];
    const stats = await ingest(EMPTY_STATS, raw, { queue, send, policy: SEND_PROFILES.balanced, now: T0 + 8_000 });

    expect(stats.accepted).toBe(3);
    expect(stats.rejected).toBe(2);
    expect(stats.sent).toBe(2);
    expect(sent.flat().map((p) => p.timestamp)).toEqual([T0, T0 + 6_000]);
    expect(queue.size).toBe(0);
  });

  it('sorts out-of-order batches before judging them', async () => {
    const { queue, send } = setup();
    const stats = await ingest(EMPTY_STATS, [fix(10, 80), fix(0, 0), fix(5, 40)], {
      queue,
      send,
      policy: SEND_PROFILES.precise,
      now: T0 + 11_000,
    });
    expect(stats.rejected).toBe(0);
    expect(stats.lastAccepted?.timestamp).toBe(T0 + 10_000);
  });

  it('keeps points queued and persisted while offline, then catches up', async () => {
    const { queue, send, storage, goOffline, goOnline } = setup();
    goOffline();
    let stats = await ingest(EMPTY_STATS, [fix(0, 0), fix(3, 30)], { queue, send, policy: SEND_PROFILES.precise, now: T0 + 4_000 });
    expect(stats.sent).toBe(0);
    expect(queue.size).toBe(2);
    expect(storage.saved).toHaveLength(2);

    goOnline();
    // Still inside the backoff window: no request yet.
    stats = await ingest(stats, [fix(6, 60)], { queue, send, policy: SEND_PROFILES.precise, now: T0 + 6_000 });
    expect(send).toHaveBeenCalledTimes(1);
    expect(queue.size).toBe(3);

    stats = await ingest(stats, [], { queue, send, policy: SEND_PROFILES.precise, now: T0 + 20_000 });
    expect(stats.sent).toBe(3);
    expect(queue.size).toBe(0);
    expect(storage.saved).toHaveLength(0);
  });
});
