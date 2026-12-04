import { decodePolyline } from '../geo/polyline';
import { getSupabase } from '../supabase';
import type { LocationFix } from '../tracking/fixes';
import type { TripStatus } from '../tracking/trip';
import { RejectedBatchError } from '../tracking/uploadQueue';
import type { DriverBackend, Trip, TripSource } from './types';

interface TripRow {
  id: string;
  status: TripStatus;
  pickup_lat: number;
  pickup_lng: number;
  dropoff_lat: number;
  dropoff_lng: number;
  pickup_label: string;
  dropoff_label: string;
  route_polyline: string | null;
  driver_name: string;
  vehicle: string | null;
}

interface PositionPayload {
  lat: number;
  lng: number;
  accuracy: number;
  speed: number | null;
  heading: number | null;
  recorded_at: string;
}

const toFix = (p: PositionPayload): LocationFix => ({
  latitude: p.lat,
  longitude: p.lng,
  accuracy: p.accuracy,
  speed: p.speed,
  heading: p.heading,
  timestamp: Date.parse(p.recorded_at),
});

async function fetchTrip(id: string): Promise<Trip> {
  const { data, error } = await getSupabase().from('trips').select('*').eq('id', id).single<TripRow>();
  if (error) throw new Error(error.message);
  return {
    id: data.id,
    status: data.status,
    pickup: { latitude: data.pickup_lat, longitude: data.pickup_lng, label: data.pickup_label },
    dropoff: { latitude: data.dropoff_lat, longitude: data.dropoff_lng, label: data.dropoff_label },
    route: data.route_polyline ? decodePolyline(data.route_polyline) : [],
    driver: { name: data.driver_name, vehicle: data.vehicle },
  };
}

/**
 * Customer side. Joins the private Realtime topic `trip:<id>`; the database
 * decides who may join (see the realtime.messages policy in the migration).
 */
export const supabaseTripSource: TripSource = {
  getTrip: fetchTrip,

  async lastPosition(id) {
    const { data } = await getSupabase()
      .from('trip_locations')
      .select('lat, lng, accuracy, speed, heading, recorded_at')
      .eq('trip_id', id)
      .order('recorded_at', { ascending: false })
      .limit(1)
      .maybeSingle<PositionPayload>();
    return data ? toFix(data) : null;
  },

  subscribe(id, listener) {
    const supabase = getSupabase();
    listener.onConnection?.('connecting');
    let closed = false;
    const channel = supabase.channel(`trip:${id}`, { config: { private: true } });

    void supabase.realtime.setAuth().then(() => {
      if (closed) return;
      channel
        .on('broadcast', { event: 'position' }, ({ payload }) => listener.onPosition(toFix(payload as PositionPayload)))
        .on('broadcast', { event: 'status' }, ({ payload }) => listener.onStatus((payload as { status: TripStatus }).status))
        .subscribe((state) => {
          if (state === 'SUBSCRIBED') listener.onConnection?.('live');
          else if (state === 'CHANNEL_ERROR' || state === 'TIMED_OUT' || state === 'CLOSED') listener.onConnection?.('offline');
        });
    });

    return () => {
      closed = true;
      void supabase.removeChannel(channel);
    };
  },
};

/** Driver side. Plain HTTPS calls only, so it also works from a background task. */
export const supabaseDriverBackend: DriverBackend = {
  getTrip: fetchTrip,

  async sendLocations(tripId, fixes) {
    const points = fixes.map((f) => ({
      lat: f.latitude,
      lng: f.longitude,
      accuracy: f.accuracy,
      speed: f.speed ?? null,
      heading: f.heading ?? null,
      recorded_at: new Date(f.timestamp).toISOString(),
    }));
    const { error } = await getSupabase().rpc('record_locations', { p_trip: tripId, p_points: points });
    // 42501: not this driver's trip. 22023: trip finished or malformed batch. Retrying cannot help.
    if (error && (error.code === '42501' || error.code === '22023')) throw new RejectedBatchError(error.message);
    if (error) throw new Error(error.message);
  },

  async advance(tripId, next) {
    const { data, error } = await getSupabase().rpc('advance_trip', { p_trip: tripId, p_next: next });
    if (error) throw new Error(error.message);
    return data as TripStatus;
  },
};
