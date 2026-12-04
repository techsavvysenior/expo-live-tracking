import { useEffect, useRef, useState } from 'react';
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

import type { Trip } from '@/lib/data/types';
import { tripSource } from '@/lib/services';
import type { TripStatus } from '@/lib/tracking/trip';
import { TripTracker, type TrackerState } from '@/lib/tracking/tripTracker';

export interface TripTracking {
  trip: Trip | null;
  status: TripStatus | null;
  tracker: TrackerState | null;
  connection: 'connecting' | 'live' | 'offline';
  error: string | null;
  /** Fixes dropped by the filter, for the debug overlay. */
  rejected: number;
}

/** Customer screen state: trip details, live position, ETA and status. */
export function useTripTracking(tripId: string): TripTracking {
  const [trip, setTrip] = useState<Trip | null>(null);
  const [status, setStatus] = useState<TripStatus | null>(null);
  const [tracker, setTracker] = useState<TrackerState | null>(null);
  const [connection, setConnection] = useState<TripTracking['connection']>('connecting');
  const [error, setError] = useState<string | null>(null);
  const [rejected, setRejected] = useState(0);
  const engine = useRef<TripTracker | null>(null);

  useEffect(() => {
    let unsubscribe: (() => void) | undefined;
    let cancelled = false;

    (async () => {
      try {
        const t = await tripSource.getTrip(tripId);
        if (cancelled) return;
        setTrip(t);
        setStatus(t.status);
        engine.current = new TripTracker(t.route.length >= 2 ? t.route : [t.pickup, t.dropoff]);

        const feed = (fix: Parameters<TripTracker['update']>[0]) => {
          const result = engine.current!.update(fix);
          if (result.verdict === 'ok') setTracker(result.state);
          else setRejected((n) => n + 1);
        };

        const last = await tripSource.lastPosition(tripId);
        if (last && !cancelled) feed(last);

        unsubscribe = tripSource.subscribe(tripId, {
          onPosition: feed,
          onStatus: (s) => {
            setStatus(s);
            if (Platform.OS !== 'web' && (s === 'arrived' || s === 'delivered')) {
              void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            }
          },
          onConnection: setConnection,
        });
      } catch (e) {
        if (!cancelled) setError((e as Error).message);
      }
    })();

    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [tripId]);

  return { trip, status, tracker, connection, error, rejected };
}
