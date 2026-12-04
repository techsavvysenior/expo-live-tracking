import { bearingDegrees, destination, distanceMeters, type LatLng } from '../geo/geo';
import type { Trip } from '../data/types';

/**
 * Sample route through Midtown Manhattan, following the street grid:
 * north on 8th Ave from W 14th St, east on W 34th St, north on 5th Ave to 42nd St.
 * In a real app this polyline comes from your routing provider.
 */
const CORNERS: LatLng[] = [
  { latitude: 40.7397, longitude: -74.0028 }, // 8th Ave & W 14th St (pickup)
  { latitude: 40.752, longitude: -73.9937 }, // 8th Ave & W 34th St
  { latitude: 40.7484, longitude: -73.9857 }, // 5th Ave & 34th St
  { latitude: 40.7531, longitude: -73.9823 }, // 5th Ave & 42nd St (drop-off)
];

/** Adds a point every ~40 m so the route bends smoothly on the map and snapping is precise. */
export function densify(points: LatLng[], step = 40): LatLng[] {
  const out: LatLng[] = [points[0]!];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const d = distanceMeters(a, b);
    const heading = bearingDegrees(a, b);
    for (let m = step; m < d; m += step) out.push(destination(a, heading, m));
    out.push(b);
  }
  return out;
}

export const SAMPLE_ROUTE = densify(CORNERS);

export const SAMPLE_TRIP: Trip = {
  id: 'demo-trip',
  status: 'to_dropoff',
  pickup: { ...CORNERS[0]!, label: 'Chelsea Kitchen, 8th Ave' },
  dropoff: { ...CORNERS[CORNERS.length - 1]!, label: 'Home, 5th Ave & 42nd St' },
  route: SAMPLE_ROUTE,
  driver: { name: 'Maya', vehicle: 'Blue e-bike · NY 4821' },
};
