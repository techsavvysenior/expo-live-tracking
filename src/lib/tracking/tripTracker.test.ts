import { destination } from '../geo/geo';
import { SAMPLE_ROUTE } from '../demo/sampleTrip';
import { Simulator } from '../demo/simulator';
import { TripTracker } from './tripTracker';

const T0 = 1_800_000_000_000;

describe('TripTracker', () => {
  it('follows the simulated courier to the door with a falling ETA', () => {
    const sim = new Simulator(SAMPLE_ROUTE);
    const tracker = new TripTracker(SAMPLE_ROUTE);
    const etas: number[] = [];
    for (let s = 0; s <= sim.durationSeconds + 20; s += 5) {
      const fix = sim.fixAt(s, T0);
      if (!fix) continue;
      const { verdict, state } = tracker.update(fix, fix.timestamp);
      expect(verdict).toBe('ok');
      expect(state!.offRoute).toBe(false);
      etas.push(state!.etaSeconds);
    }
    expect(tracker.current!.remaining).toBeLessThan(10);
    expect(etas[etas.length - 1]).toBe(0);
    // Mostly decreasing: allow small upticks at lights, never big jumps.
    for (let i = 1; i < etas.length; i++) expect(etas[i]! - etas[i - 1]!).toBeLessThan(25);
  });

  it('never moves progress backwards because of noise', () => {
    const tracker = new TripTracker(SAMPLE_ROUTE);
    const sim = new Simulator(SAMPLE_ROUTE);
    const a = sim.fixAt(40, T0)!;
    tracker.update(a, a.timestamp);
    const before = tracker.current!.along;
    const behind = { ...destination(a, 200, 8), accuracy: 6, timestamp: a.timestamp + 1_000 };
    tracker.update(behind, behind.timestamp);
    expect(tracker.current!.along).toBeGreaterThanOrEqual(before);
  });

  it('switches to the raw position when the driver leaves the route', () => {
    const tracker = new TripTracker(SAMPLE_ROUTE);
    const start = { ...SAMPLE_ROUTE[0]!, accuracy: 5, timestamp: T0 };
    tracker.update(start, T0);
    const detour = { ...destination(SAMPLE_ROUTE[3]!, 270, 250), accuracy: 5, timestamp: T0 + 60_000 };
    const { state } = tracker.update(detour, detour.timestamp);
    expect(state!.offRoute).toBe(true);
    expect(state!.position).toEqual({ latitude: detour.latitude, longitude: detour.longitude });
  });

  it('ignores a bad fix and keeps the last good state', () => {
    const tracker = new TripTracker(SAMPLE_ROUTE);
    const good = { ...SAMPLE_ROUTE[2]!, accuracy: 5, timestamp: T0 };
    tracker.update(good, T0);
    const { verdict, state } = tracker.update({ ...SAMPLE_ROUTE[2]!, accuracy: 900, timestamp: T0 + 1_000 }, T0 + 1_000);
    expect(verdict).toBe('inaccurate');
    expect(state!.lastFix).toBe(good);
  });
});
