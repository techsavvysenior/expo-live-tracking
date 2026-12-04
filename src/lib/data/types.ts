import type { LatLng } from '../geo/geo';
import type { LocationFix } from '../tracking/fixes';
import type { TripStatus } from '../tracking/trip';

export interface Place extends LatLng {
  label: string;
}

export interface Trip {
  id: string;
  status: TripStatus;
  pickup: Place;
  dropoff: Place;
  /** Decoded route. Empty when the backend has no route yet; the map then draws a straight line. */
  route: LatLng[];
  driver: { name: string; vehicle: string | null };
}

export interface TripListener {
  onPosition: (fix: LocationFix) => void;
  onStatus: (status: TripStatus) => void;
  onConnection?: (state: 'connecting' | 'live' | 'offline') => void;
}

/** What the customer screen needs. Implemented by the demo simulator and by Supabase. */
export interface TripSource {
  getTrip(id: string): Promise<Trip>;
  /** Last stored position, so the map is not empty while waiting for the next live update. */
  lastPosition(id: string): Promise<LocationFix | null>;
  subscribe(id: string, listener: TripListener): () => void;
}

/** What the driver screen needs. */
export interface DriverBackend {
  getTrip(id: string): Promise<Trip>;
  sendLocations(tripId: string, fixes: LocationFix[]): Promise<void>;
  advance(tripId: string, next: TripStatus): Promise<TripStatus>;
}
