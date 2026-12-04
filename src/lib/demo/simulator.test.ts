import { distanceMeters } from '../geo/geo';
import { projectOntoRoute } from '../geo/route';
import { judgeFix } from '../tracking/fixes';
import { SAMPLE_ROUTE, SAMPLE_TRIP } from './sampleTrip';
import { DEFAULT_SIMULATION, distanceAt, Simulator } from './simulator';

describe('sample trip', () => {
  it('is a realistic Midtown delivery', () => {
    const sim = new Simulator(SAMPLE_ROUTE);
    expect(sim.route.length).toBeGreaterThan(2_500);
    expect(sim.route.length).toBeLessThan(3_500);
    // Consecutive points are at most ~40 m apart.
    for (let i = 1; i < SAMPLE_ROUTE.length; i++) {
      expect(distanceMeters(SAMPLE_ROUTE[i - 1]!, SAMPLE_ROUTE[i]!)).toBeLessThanOrEqual(40.5);
    }
    expect(SAMPLE_TRIP.route).toBe(SAMPLE_ROUTE);
  });
});

describe('Simulator', () => {
  const sim = new Simulator(SAMPLE_ROUTE);
  const start = 1_800_000_000_000;

  it('stops at lights', () => {
    const legTime = DEFAULT_SIMULATION.lightEvery / DEFAULT_SIMULATION.cruise;
    expect(distanceAt(legTime + 5, DEFAULT_SIMULATION)).toBe(DEFAULT_SIMULATION.lightEvery);
  });

  it('goes quiet during the dropout window', () => {
    expect(sim.fixAt(100, start)).toBeNull();
    expect(sim.fixAt(130, start)).not.toBeNull();
  });

  it('produces fixes that stay near the route and pass the filter', () => {
    let previous = null;
    for (let s = 0; s < 90; s += 3) {
      const fix = sim.fixAt(s, start)!;
      expect(projectOntoRoute(sim.route, fix).offset).toBeLessThan(DEFAULT_SIMULATION.noise + 1);
      expect(judgeFix(previous, fix, fix.timestamp)).toBe('ok');
      previous = fix;
    }
  });

  it('ends at the drop-off', () => {
    const fix = sim.fixAt(sim.durationSeconds + 30, start)!;
    expect(distanceMeters(fix, SAMPLE_TRIP.dropoff)).toBeLessThan(DEFAULT_SIMULATION.noise + 1);
  });
});
