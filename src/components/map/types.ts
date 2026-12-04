import type { Place } from '@/lib/data/types';
import type { LatLng } from '@/lib/geo/geo';
import type { SignalQuality } from '@/lib/tracking/fixes';

export interface TrackingMapProps {
  route: LatLng[];
  /** Part of the route still ahead of the courier. */
  ahead: LatLng[] | null;
  pickup: Place;
  dropoff: Place;
  courier: LatLng | null;
  heading: number | null;
  accuracy: number | null;
  offRoute?: boolean;
  signal: SignalQuality;
  /** Space covered by the bottom panel, so the camera keeps markers visible above it. */
  bottomInset: number;
  /** Keep the camera on the courier as it moves. */
  follow?: boolean;
}
