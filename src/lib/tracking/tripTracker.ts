import type { LatLng } from '../geo/geo';
import { buildRoute, projectOntoRoute, remainingPath, type Route } from '../geo/route';
import { EtaEstimator } from './eta';
import { judgeFix, type FixVerdict, type LocationFix } from './fixes';

export interface TrackerState {
  /** Position to draw: snapped to the route, or raw when the driver left the route. */
  position: LatLng;
  heading: number | null;
  accuracy: number;
  along: number;
  remaining: number;
  etaSeconds: number;
  offRoute: boolean;
  /** Route still ahead, for the bold part of the line. */
  ahead: LatLng[];
  lastFix: LocationFix;
}

/** A driver more than this far from the route is treated as having taken another way. */
const OFF_ROUTE_METERS = 60;

/**
 * Turns a stream of raw driver fixes into what the customer screen draws.
 * Filters bad fixes, snaps to the route, never lets progress go backwards
 * because of GPS noise, and keeps a calm ETA.
 */
export class TripTracker {
  readonly route: Route;
  private readonly eta = new EtaEstimator();
  private segmentHint: number | undefined;
  private state: TrackerState | null = null;

  constructor(path: LatLng[]) {
    this.route = buildRoute(path);
  }

  get current() {
    return this.state;
  }

  update(fix: LocationFix, now = Date.now()): { verdict: FixVerdict; state: TrackerState | null } {
    const verdict = judgeFix(this.state?.lastFix ?? null, fix, now);
    if (verdict !== 'ok') return { verdict, state: this.state };

    const projection = projectOntoRoute(this.route, fix, this.segmentHint);
    const offRoute = projection.offset > OFF_ROUTE_METERS + fix.accuracy;
    if (!offRoute) this.segmentHint = projection.segment;

    // Noise can put a fix a few meters behind the last one; progress only moves forward.
    const along = offRoute ? (this.state?.along ?? projection.along) : Math.max(this.state?.along ?? 0, projection.along);
    const remaining = Math.max(0, this.route.length - along) + (offRoute ? projection.offset : 0);

    this.state = {
      position: offRoute ? { latitude: fix.latitude, longitude: fix.longitude } : projection.point,
      heading: fix.heading ?? null,
      accuracy: fix.accuracy,
      along,
      remaining,
      etaSeconds: this.eta.update(along, remaining, fix.timestamp),
      offRoute,
      ahead: remainingPath(this.route, along),
      lastFix: fix,
    };
    return { verdict, state: this.state };
  }
}
