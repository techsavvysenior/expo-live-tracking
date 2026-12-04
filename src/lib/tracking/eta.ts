/**
 * Smoothed ETA.
 *
 * Raw "distance / current speed" jumps wildly: it is infinite at a red light
 * and optimistic on an empty stretch. This keeps an exponential moving
 * average of observed progress speed, never lets it fall below a typical
 * city crawl, and limits how fast the displayed ETA may change, so the
 * customer sees a number that moves calmly in the right direction.
 */
export interface EtaOptions {
  /** Weight of the newest speed sample, 0..1. */
  alpha: number;
  /** Floor speed while stopped, m/s (about 11 km/h of city traffic). */
  minSpeed: number;
  /** Speed used before any movement is observed, m/s. */
  initialSpeed: number;
  /** Max change of the shown ETA per real second, seconds. */
  maxSlewPerSecond: number;
}

export const DEFAULT_ETA: EtaOptions = { alpha: 0.25, minSpeed: 3, initialSpeed: 8, maxSlewPerSecond: 4 };

export class EtaEstimator {
  private speed: number;
  private lastAlong: number | null = null;
  private lastTime: number | null = null;
  private shown: number | null = null;

  constructor(private readonly opts: EtaOptions = DEFAULT_ETA) {
    this.speed = opts.initialSpeed;
  }

  /**
   * @param along meters travelled along the route
   * @param remaining meters left to the destination
   * @param time ms timestamp of the fix
   * @returns seconds to arrival
   */
  update(along: number, remaining: number, time: number): number {
    if (this.lastAlong !== null && this.lastTime !== null && time > this.lastTime) {
      const dt = (time - this.lastTime) / 1000;
      const progressSpeed = Math.max(0, (along - this.lastAlong) / dt);
      this.speed = this.opts.alpha * progressSpeed + (1 - this.opts.alpha) * this.speed;
    }

    const raw = remaining / Math.max(this.opts.minSpeed, this.speed);
    if (this.shown === null || this.lastTime === null) {
      this.shown = raw;
    } else {
      const dt = Math.max(0, (time - this.lastTime) / 1000);
      const expected = this.shown - dt; // Time passing alone lowers the ETA.
      const maxStep = this.opts.maxSlewPerSecond * dt;
      this.shown = Math.max(0, expected + Math.max(-maxStep, Math.min(maxStep, raw - expected)));
    }

    this.lastAlong = along;
    this.lastTime = time;
    return remaining < 30 ? 0 : this.shown;
  }

  get smoothedSpeed() {
    return this.speed;
  }
}

/** "Arriving", "1 min", "12 min", "1 h 5 min" */
export function formatEta(seconds: number): string {
  if (seconds < 45) return 'Arriving';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

export function formatDistance(meters: number, units: 'metric' | 'imperial' = 'imperial'): string {
  if (units === 'imperial') {
    const miles = meters / 1609.344;
    return miles < 0.1 ? `${Math.round(meters * 3.28084)} ft` : `${miles.toFixed(miles < 10 ? 1 : 0)} mi`;
  }
  return meters < 1000 ? `${Math.round(meters)} m` : `${(meters / 1000).toFixed(1)} km`;
}
