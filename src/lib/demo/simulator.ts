import { bearingDegrees, destination, type LatLng } from '../geo/geo';
import { buildRoute, pointAlong, type Route } from '../geo/route';
import type { LocationFix } from '../tracking/fixes';

export interface SimulationOptions {
  /** Cruising speed, m/s (8 m/s ≈ 29 km/h, a city e-bike). */
  cruise: number;
  /** Stop at a light roughly every this many meters. */
  lightEvery: number;
  lightSeconds: number;
  /** Seconds during which the device reports nothing, like a tunnel or a dead zone. */
  dropout: [number, number];
  /** Max GPS noise, meters. */
  noise: number;
}

export const DEFAULT_SIMULATION: SimulationOptions = {
  cruise: 8,
  lightEvery: 420,
  lightSeconds: 14,
  dropout: [95, 120],
  noise: 6,
};

/** Small deterministic PRNG so the demo looks the same on every run and in tests. */
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Meters travelled after `seconds`, including stops at lights. */
export function distanceAt(seconds: number, opts: SimulationOptions): number {
  const legTime = opts.lightEvery / opts.cruise;
  const cycle = legTime + opts.lightSeconds;
  const full = Math.floor(seconds / cycle);
  const rest = seconds - full * cycle;
  return full * opts.lightEvery + Math.min(rest, legTime) * opts.cruise;
}

/**
 * Drives a fake courier along the route. Returns null while the device is in
 * the dropout window, so the "signal lost" UI and the catch-up logic can be
 * seen without leaving your desk.
 */
export class Simulator {
  readonly route: Route;
  private readonly random: () => number;

  constructor(
    path: LatLng[],
    private readonly opts: SimulationOptions = DEFAULT_SIMULATION,
    seed = 7,
  ) {
    this.route = buildRoute(path);
    this.random = mulberry32(seed);
  }

  get durationSeconds() {
    let s = 0;
    while (distanceAt(s, this.opts) < this.route.length) s += 1;
    return s;
  }

  fixAt(seconds: number, startedAt: number): LocationFix | null {
    if (seconds >= this.opts.dropout[0] && seconds < this.opts.dropout[1]) return null;

    const along = Math.min(this.route.length, distanceAt(seconds, this.opts));
    const { point, segment } = pointAlong(this.route, along);
    const heading = bearingDegrees(this.route.points[segment]!, this.route.points[segment + 1] ?? point);
    const moving = distanceAt(seconds + 1, this.opts) > along && along < this.route.length;

    const jitter = destination(point, this.random() * 360, this.random() * this.opts.noise);
    return {
      ...jitter,
      accuracy: 4 + this.random() * 8,
      speed: moving ? this.opts.cruise : 0,
      heading,
      timestamp: startedAt + seconds * 1000,
    };
  }
}
