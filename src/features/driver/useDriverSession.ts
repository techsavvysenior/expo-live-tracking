import { useCallback, useEffect, useRef, useState } from 'react';
import * as Haptics from 'expo-haptics';
import * as Location from 'expo-location';
import { Platform } from 'react-native';

import { isDemo } from '@/lib/config';
import type { Trip } from '@/lib/data/types';
import { demoNetwork, driverBackend } from '@/lib/services';
import { kv } from '@/lib/storage';
import type { SendProfile } from '@/lib/tracking/fixes';
import { isFinished, isSharingStatus, NEXT, type TripStatus } from '@/lib/tracking/trip';
import { canUseBackground, startSource, type RunningSource, type SourceKind } from './locationSource';
import {
  clearActiveSession,
  flushPending,
  getActiveSession,
  LOCATION_TASK,
  resetStats,
  setActiveSession,
  snapshot,
  subscribe,
  type DriverSnapshot,
} from './session';

export interface Permissions {
  foreground: boolean;
  background: boolean;
  /** The user said no and the OS will not ask again; only Settings can change it. */
  blocked: boolean;
}

const PROFILE_KEY = 'waypoint.driver.profile';

export async function readPermissions(): Promise<Permissions> {
  if (isDemo) return { foreground: true, background: true, blocked: false };
  const fg = await Location.getForegroundPermissionsAsync();
  const bg = Platform.OS === 'web' ? { granted: false } : await Location.getBackgroundPermissionsAsync().catch(() => ({ granted: false }));
  return { foreground: fg.granted, background: bg.granted, blocked: !fg.granted && !fg.canAskAgain };
}

export type StartResult = 'started' | 'needs-permission' | 'error';

/** Driver screen state and actions: the delivery lifecycle plus location sharing. */
export function useDriverSession(tripId: string) {
  const [trip, setTrip] = useState<Trip | null>(null);
  const [status, setStatus] = useState<TripStatus | null>(null);
  const [profile, setProfileState] = useState<SendProfile>(() => kv.get<SendProfile>(PROFILE_KEY, 'balanced'));
  const [source, setSource] = useState<SourceKind | null>(null);
  const [stats, setStats] = useState<DriverSnapshot>(() => snapshot(tripId));
  const [permissions, setPermissions] = useState<Permissions | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOfflineState] = useState(() => demoNetwork?.isOffline() ?? false);
  const running = useRef<RunningSource | null>(null);

  const refreshPermissions = useCallback(async () => {
    const p = await readPermissions();
    setPermissions(p);
    return p;
  }, []);

  const stop = useCallback(async () => {
    await running.current?.stop();
    running.current = null;
    clearActiveSession();
    setSource(null);
    // Last attempt to deliver what is queued before the screen goes quiet.
    await flushPending().catch(() => undefined);
  }, []);

  const start = useCallback(
    async (withProfile: SendProfile = profile): Promise<StartResult> => {
      const p = await refreshPermissions();
      if (!p.foreground) return 'needs-permission';
      try {
        await running.current?.stop();
        setActiveSession({ tripId, profile: withProfile, startedAt: Date.now() });
        running.current = await startSource(withProfile, p.background);
        setSource(running.current.kind);
        return 'started';
      } catch (e) {
        clearActiveSession();
        setError((e as Error).message);
        return 'error';
      }
    },
    [profile, refreshPermissions, tripId],
  );

  // Load the trip, and reattach to a delivery that was still sharing when the app was closed.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const t = await driverBackend.getTrip(tripId);
        if (cancelled) return;
        setTrip(t);
        setStatus(t.status);
        await refreshPermissions();
        const active = getActiveSession();
        // The demo trip restarts on every launch, so its counters should too.
        if (isDemo && active?.tripId !== tripId) {
          resetStats(tripId);
          setStats(snapshot(tripId));
        }
        if (active?.tripId === tripId) {
          const backgroundRunning = canUseBackground && (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK).catch(() => false));
          if (cancelled) return;
          if (backgroundRunning) {
            running.current = { kind: 'background', stop: () => Location.stopLocationUpdatesAsync(LOCATION_TASK) };
            setSource('background');
          } else {
            await start(active.profile);
          }
        }
      } catch (e) {
        if (!cancelled) setError((e as Error).message);
      }
    })();
    return () => {
      cancelled = true;
    };
    // Runs once per trip; `start` is stable for a given trip and profile.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tripId]);

  // Live stats from every source, including background batches.
  useEffect(() => subscribe(setStats), []);

  // Foreground UI never outlives the screen. A background task keeps running on purpose.
  useEffect(
    () => () => {
      if (running.current && running.current.kind !== 'background') void running.current.stop();
    },
    [],
  );

  // Retry queued points on a timer, so a recovered network drains the queue without waiting for the next fix.
  useEffect(() => {
    if (!source) return;
    const id = setInterval(() => {
      if (snapshot(tripId).queued > 0) void flushPending();
    }, 3_000);
    return () => clearInterval(id);
  }, [source, tripId]);

  const nextStatus = status ? NEXT[status].find((s) => s !== 'cancelled') ?? null : null;

  const move = useCallback(
    async (next: TripStatus): Promise<StartResult | 'moved'> => {
      if (!status) return 'error';
      setBusy(true);
      setError(null);
      try {
        // Ask for location before the driver leaves for pickup, not halfway there.
        if (isSharingStatus(next) && !source) {
          const result = await start();
          if (result !== 'started') return result;
        }
        // Deliver the last points while the trip is still active; the server refuses them afterwards.
        if (isFinished(next)) await flushPending().catch(() => undefined);
        const confirmed = await driverBackend.advance(tripId, next);
        setStatus(confirmed);
        if (Platform.OS !== 'web') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        if (isFinished(confirmed)) await stop();
        return 'moved';
      } catch (e) {
        setError((e as Error).message);
        return 'error';
      } finally {
        setBusy(false);
      }
    },
    [source, start, status, stop, tripId],
  );

  const setProfile = useCallback(
    async (next: SendProfile) => {
      setProfileState(next);
      kv.set(PROFILE_KEY, next);
      if (source) await start(next);
    },
    [source, start],
  );

  const setOffline = useCallback((value: boolean) => {
    demoNetwork?.setOffline(value);
    setOfflineState(value);
    if (!value) void flushPending();
  }, []);

  return {
    trip,
    status,
    nextStatus,
    profile,
    source,
    stats,
    permissions,
    busy,
    error,
    offline,
    advance: () => (nextStatus ? move(nextStatus) : Promise.resolve('error' as const)),
    cancel: () => move('cancelled'),
    start,
    stop,
    setProfile,
    setOffline,
    refreshPermissions,
  };
}
