import { destination } from '../geo/geo';
import { DEFAULT_ETA, EtaEstimator, formatDistance, formatEta } from './eta';
import { judgeFix, SEND_PROFILES, shouldSend, signalQuality, type LocationFix } from './fixes';
import { Geofence } from './geofence';
import { canAdvance, isSharingStatus, NEXT, stepIndex, TRIP_STATUSES } from './trip';
import { memoryStorage, RejectedBatchError, UploadQueue } from './uploadQueue';

const ORIGIN = { latitude: 40.7128, longitude: -74.006 };
const NOW = 1_800_000_000_000;
const fix = (meters: number, t: number, accuracy = 8): LocationFix => ({ ...destination(ORIGIN, 90, meters), accuracy, timestamp: NOW + t });

describe('judgeFix', () => {
  it('accepts a normal first fix and normal movement', () => {
    expect(judgeFix(null, fix(0, 0), NOW)).toBe('ok');
    expect(judgeFix(fix(0, 0), fix(50, 5_000), NOW + 5_000)).toBe('ok');
  });

  it('rejects inaccurate, stale, invalid and null-island fixes', () => {
    expect(judgeFix(null, fix(0, 0, 500), NOW)).toBe('inaccurate');
    expect(judgeFix(null, fix(0, 0), NOW + 10 * 60_000)).toBe('stale');
    expect(judgeFix(null, { latitude: 0, longitude: 0, accuracy: 5, timestamp: NOW }, NOW)).toBe('invalid');
  });

  it('rejects teleports but tolerates movement inside the accuracy margin', () => {
    expect(judgeFix(fix(0, 0), fix(2_000, 1_000), NOW + 1_000)).toBe('jump');
    expect(judgeFix(fix(0, 0, 40), fix(120, 1_000, 40), NOW + 1_000)).toBe('ok');
  });

  it('flags duplicates and out-of-order fixes', () => {
    expect(judgeFix(fix(0, 1_000), fix(0, 1_000), NOW + 1_000)).toBe('duplicate');
    expect(judgeFix(fix(0, 2_000), fix(10, 1_000), NOW + 2_000)).toBe('out_of_order');
  });
});

describe('shouldSend', () => {
  const policy = SEND_PROFILES.balanced;
  it('throttles by time and distance, with a heartbeat', () => {
    expect(shouldSend(null, fix(0, 0), policy)).toBe(true);
    expect(shouldSend(fix(0, 0), fix(100, 1_000), policy)).toBe(false); // too soon
    expect(shouldSend(fix(0, 0), fix(5, 10_000), policy)).toBe(false); // barely moved
    expect(shouldSend(fix(0, 0), fix(40, 10_000), policy)).toBe(true);
    expect(shouldSend(fix(0, 0), fix(0, 31_000), policy)).toBe(true); // heartbeat
  });
});

describe('signalQuality', () => {
  it('degrades with age and accuracy', () => {
    expect(signalQuality(fix(0, 0), NOW + 5_000)).toBe('live');
    expect(signalQuality(fix(0, 0, 60), NOW + 5_000)).toBe('weak');
    expect(signalQuality(fix(0, 0), NOW + 30_000)).toBe('weak');
    expect(signalQuality(fix(0, 0), NOW + 90_000)).toBe('lost');
    expect(signalQuality(null, NOW)).toBe('lost');
  });
});

describe('EtaEstimator', () => {
  it('counts down steadily at constant speed', () => {
    const eta = new EtaEstimator({ ...DEFAULT_ETA, initialSpeed: 10 });
    const first = eta.update(0, 3_000, 0);
    const later = eta.update(100, 2_900, 10_000);
    expect(first).toBeCloseTo(300, 0);
    expect(later).toBeCloseTo(290, 0);
  });

  it('does not explode at a red light', () => {
    const eta = new EtaEstimator({ ...DEFAULT_ETA, initialSpeed: 10 });
    let t = 0;
    const along = 0;
    let last = eta.update(along, 2_000, t);
    for (let i = 0; i < 6; i++) {
      t += 5_000; // stopped for 30 s
      const next = eta.update(along, 2_000, t);
      expect(next - last).toBeLessThanOrEqual(DEFAULT_ETA.maxSlewPerSecond * 5 + 1e-9);
      last = next;
    }
    expect(last).toBeLessThan(2_000 / DEFAULT_ETA.minSpeed);
  });

  it('reports zero when basically there', () => {
    expect(new EtaEstimator().update(0, 10, 0)).toBe(0);
  });

  it('formats times and distances', () => {
    expect(formatEta(20)).toBe('Arriving');
    expect(formatEta(400)).toBe('7 min');
    expect(formatEta(3_900)).toBe('1 h 5 min');
    expect(formatDistance(50)).toBe('164 ft');
    expect(formatDistance(4_000)).toBe('2.5 mi');
    expect(formatDistance(1_500, 'metric')).toBe('1.5 km');
  });
});

describe('Geofence', () => {
  it('fires enter once and exit only past the hysteresis band', () => {
    const fence = new Geofence(ORIGIN, 100);
    const at = (m: number) => destination(ORIGIN, 0, m);
    expect(fence.update(at(300))).toBeNull();
    expect(fence.update(at(90))).toBe('enter');
    expect(fence.update(at(80))).toBeNull();
    expect(fence.update(at(120))).toBeNull(); // noise at the edge
    expect(fence.update(at(140))).toBe('exit');
  });
});

describe('trip lifecycle', () => {
  it('only allows forward moves and cancellation before arrival', () => {
    expect(canAdvance('assigned', 'to_pickup')).toBe(true);
    expect(canAdvance('to_pickup', 'delivered')).toBe(false);
    expect(canAdvance('arrived', 'cancelled')).toBe(false);
    expect(NEXT.delivered).toEqual([]);
  });

  it('shares location only during the active legs', () => {
    expect(TRIP_STATUSES.filter(isSharingStatus)).toEqual(['to_pickup', 'at_pickup', 'to_dropoff', 'arrived']);
    expect(stepIndex('to_dropoff')).toBe(1);
  });
});

describe('UploadQueue', () => {
  const points = (n: number) => Array.from({ length: n }, (_, i) => fix(i * 10, i * 1_000));

  it('persists before sending and sends oldest first in batches', async () => {
    const storage = memoryStorage();
    const q = new UploadQueue(storage, { batchSize: 2, maxQueued: 100, baseDelayMs: 1_000, maxDelayMs: 10_000 });
    points(5).forEach((p) => q.enqueue(p));
    expect(storage.saved).toHaveLength(5);

    const sent: number[] = [];
    const delivered = await q.flush(async (batch) => void sent.push(batch.length), 0);
    expect(sent).toEqual([2, 2, 1]);
    expect(delivered).toBe(5);
    expect(q.size).toBe(0);
    expect(storage.saved).toHaveLength(0);
  });

  it('drops a batch the server refused for good, and carries on', async () => {
    const storage = memoryStorage();
    const q = new UploadQueue(storage, { batchSize: 2, maxQueued: 100, baseDelayMs: 1_000, maxDelayMs: 10_000 });
    points(4).forEach((p) => q.enqueue(p));
    let calls = 0;
    const delivered = await q.flush(async () => {
      calls += 1;
      if (calls === 1) throw new RejectedBatchError('trip is not active');
    }, 0);
    expect(delivered).toBe(2);
    expect(q.size).toBe(0);
    expect(q.retryAt).toBe(0);
    expect(storage.saved).toHaveLength(0);
  });

  it('keeps the batch on failure and backs off', async () => {
    const q = new UploadQueue(memoryStorage(), { batchSize: 10, maxQueued: 100, baseDelayMs: 1_000, maxDelayMs: 10_000 }, () => 0.5);
    points(3).forEach((p) => q.enqueue(p));
    const delivered = await q.flush(async () => {
      throw new Error('offline');
    }, 0);
    expect(delivered).toBe(0);
    expect(q.size).toBe(3);
    // First retry waits up to baseDelay, with jitter (0.5 here).
    expect(q.retryAt).toBe(500);
    // Too early: nothing is attempted.
    expect(await q.flush(async () => undefined, q.retryAt - 1)).toBe(0);
    // On time: the kept batch goes out.
    expect(await q.flush(async () => undefined, q.retryAt)).toBe(3);
  });

  it('caps storage by dropping the oldest points', () => {
    const q = new UploadQueue(memoryStorage(), { batchSize: 10, maxQueued: 3, baseDelayMs: 1, maxDelayMs: 1 });
    points(5).forEach((p) => q.enqueue(p));
    expect(q.size).toBe(3);
  });

  it('survives an app restart', () => {
    const storage = memoryStorage(points(4));
    expect(new UploadQueue(storage).size).toBe(4);
  });

  it('shares one flush between concurrent callers', async () => {
    const q = new UploadQueue(memoryStorage(points(3)));
    let calls = 0;
    const send = async () => {
      calls++;
      await new Promise((r) => setTimeout(r, 5));
    };
    await Promise.all([q.flush(send, 0), q.flush(send, 0)]);
    expect(calls).toBe(1);
  });
});
