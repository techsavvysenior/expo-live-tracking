import { config } from '../config';
import type { DriverBackend, Trip, TripListener, TripSource } from '../data/types';
import { Geofence } from '../tracking/geofence';
import type { LocationFix } from '../tracking/fixes';
import type { TripStatus } from '../tracking/trip';
import { SAMPLE_TRIP } from './sampleTrip';
import { Simulator } from './simulator';

/**
 * Customer-side demo: a simulated courier drives the sample route faster than
 * real time, goes quiet in a "tunnel" for a while, arrives (detected by a
 * geofence, as a real backend could) and is marked delivered.
 */
export const demoTripSource: TripSource = {
  async getTrip() {
    return SAMPLE_TRIP;
  },

  async lastPosition() {
    return null;
  },

  subscribe(_id, listener: TripListener) {
    const sim = new Simulator(SAMPLE_TRIP.route);
    const fence = new Geofence(SAMPLE_TRIP.dropoff, 60);
    const startedAt = Date.now();
    let status: TripStatus = SAMPLE_TRIP.status;
    let deliveredTimer: ReturnType<typeof setTimeout> | undefined;

    listener.onConnection?.('connecting');
    const connectTimer = setTimeout(() => listener.onConnection?.('live'), 400);

    const tick = setInterval(() => {
      const simSeconds = ((Date.now() - startedAt) / 1000) * config.demoSpeedup;
      const fix = sim.fixAt(simSeconds, startedAt);
      if (!fix) return; // In the dropout window: no updates, like a real dead zone.

      // Report the fix with a real-time timestamp so freshness checks behave normally.
      listener.onPosition({ ...fix, timestamp: Date.now() });

      if (status === 'to_dropoff' && fence.update(fix, fix.accuracy) === 'enter') {
        status = 'arrived';
        listener.onStatus(status);
        deliveredTimer = setTimeout(() => listener.onStatus('delivered'), 6_000);
      }
    }, 1_000);

    return () => {
      clearInterval(tick);
      clearTimeout(connectTimer);
      clearTimeout(deliveredTimer);
    };
  },
};

/** Driver-side demo backend: accepts uploads and status changes locally. */
export function createDemoDriverBackend(): DriverBackend & {
  uploaded: LocationFix[];
  setOffline: (offline: boolean) => void;
  isOffline: () => boolean;
} {
  let trip: Trip = { ...SAMPLE_TRIP, status: 'assigned' };
  let offline = false;
  const uploaded: LocationFix[] = [];
  return {
    uploaded,
    setOffline: (value) => void (offline = value),
    isOffline: () => offline,
    async getTrip() {
      return trip;
    },
    async sendLocations(_id, fixes) {
      await new Promise((r) => setTimeout(r, 120));
      if (offline) throw new Error('Network request failed');
      uploaded.push(...fixes);
    },
    async advance(_id, next) {
      trip = { ...trip, status: next };
      return next;
    },
  };
}
