import { distanceMeters, interpolate, type LatLng } from './geo';

export interface Route {
  points: LatLng[];
  /** cumulative[i] = meters from the start to points[i]. */
  cumulative: number[];
  length: number;
}

export function buildRoute(points: LatLng[]): Route {
  if (points.length < 2) throw new Error('A route needs at least two points');
  const cumulative = [0];
  for (let i = 1; i < points.length; i++) {
    cumulative.push(cumulative[i - 1]! + distanceMeters(points[i - 1]!, points[i]!));
  }
  return { points, cumulative, length: cumulative[cumulative.length - 1]! };
}

export interface Projection {
  /** Closest point on the route. */
  point: LatLng;
  /** Meters from the route start to `point`. */
  along: number;
  /** Meters between the raw position and the route. */
  offset: number;
  segment: number;
}

/**
 * Snaps a position to the closest point on the route.
 * Uses a local flat projection per segment, which is accurate to well under
 * a meter at city scale and much cheaper than geodesic math on every fix.
 */
export function projectOntoRoute(route: Route, p: LatLng, hintSegment?: number): Projection {
  let best: Projection | null = null;
  // With a hint (last known segment) only nearby segments are checked, so a
  // route that loops back near itself does not make the driver jump ahead.
  const from = hintSegment === undefined ? 0 : Math.max(0, hintSegment - 2);
  const to = hintSegment === undefined ? route.points.length - 1 : Math.min(route.points.length - 1, hintSegment + 8);

  for (let i = from; i < to; i++) {
    const a = route.points[i]!;
    const b = route.points[i + 1]!;
    const cosLat = Math.cos((a.latitude * Math.PI) / 180);
    const bx = (b.longitude - a.longitude) * cosLat;
    const by = b.latitude - a.latitude;
    const px = (p.longitude - a.longitude) * cosLat;
    const py = p.latitude - a.latitude;
    const len2 = bx * bx + by * by;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, (px * bx + py * by) / len2));
    const point = interpolate(a, b, t);
    const offset = distanceMeters(p, point);
    if (!best || offset < best.offset) {
      best = { point, offset, segment: i, along: route.cumulative[i]! + distanceMeters(a, point) };
    }
  }
  return best!;
}

/** The point `meters` from the start, clamped to the route. */
export function pointAlong(route: Route, meters: number): { point: LatLng; segment: number } {
  const d = Math.max(0, Math.min(route.length, meters));
  let lo = 0;
  let hi = route.cumulative.length - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (route.cumulative[mid]! <= d) lo = mid;
    else hi = mid;
  }
  const segLen = route.cumulative[hi]! - route.cumulative[lo]!;
  const t = segLen === 0 ? 0 : (d - route.cumulative[lo]!) / segLen;
  return { point: interpolate(route.points[lo]!, route.points[hi]!, t), segment: lo };
}

/** Points from `along` to the end, for drawing the part of the route still ahead. */
export function remainingPath(route: Route, along: number): LatLng[] {
  const { point, segment } = pointAlong(route, along);
  return [point, ...route.points.slice(segment + 1)];
}
