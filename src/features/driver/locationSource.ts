import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Location from 'expo-location';
import { Platform } from 'react-native';

import { config, isDemo } from '@/lib/config';
import { SAMPLE_ROUTE } from '@/lib/demo/sampleTrip';
import { Simulator } from '@/lib/demo/simulator';
import type { SendProfile } from '@/lib/tracking/fixes';
import { fromLocationObject, handleFixes, LOCATION_TASK } from './session';

export type SourceKind = 'background' | 'foreground' | 'simulated';

export interface RunningSource {
  kind: SourceKind;
  stop: () => Promise<void>;
}

/**
 * What the OS is asked for, per send profile. The pipeline throttles again
 * on its side, but asking the OS for fewer, coarser fixes is what actually
 * saves battery: the GPS chip can sleep between them.
 */
const OS_OPTIONS: Record<SendProfile, Location.LocationOptions & { deferredUpdatesInterval?: number }> = {
  precise: { accuracy: Location.Accuracy.BestForNavigation, timeInterval: 2_000, distanceInterval: 5 },
  balanced: { accuracy: Location.Accuracy.High, timeInterval: 5_000, distanceInterval: 15 },
  batterySaver: { accuracy: Location.Accuracy.Balanced, timeInterval: 15_000, distanceInterval: 50, deferredUpdatesInterval: 30_000 },
};

/** Expo Go cannot run background location; a development build can. */
export const isExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

export const canUseBackground = Platform.OS !== 'web' && !isExpoGo && !isDemo;

/**
 * Starts the best location source available:
 * - demo mode: a simulated courier, so the full flow works at a desk
 * - development or store build with "Always" permission: OS background
 *   updates, with an Android foreground service notification
 * - otherwise: a foreground watcher that stops when the app is closed
 */
export async function startSource(profile: SendProfile, backgroundGranted: boolean): Promise<RunningSource> {
  if (isDemo) return startSimulated();

  if (canUseBackground && backgroundGranted) {
    await Location.startLocationUpdatesAsync(LOCATION_TASK, {
      ...OS_OPTIONS[profile],
      activityType: Location.ActivityType.OtherNavigation,
      pausesUpdatesAutomatically: false,
      showsBackgroundLocationIndicator: true,
      foregroundService: {
        notificationTitle: 'Sharing your location',
        notificationBody: 'The customer can see your position until this delivery ends.',
        notificationColor: '#0F9D7A',
        killServiceOnDestroy: false,
      },
    });
    return {
      kind: 'background',
      stop: async () => {
        if (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK)) await Location.stopLocationUpdatesAsync(LOCATION_TASK);
      },
    };
  }

  const sub = await Location.watchPositionAsync(OS_OPTIONS[profile], (l) => void handleFixes([fromLocationObject(l)]));
  return {
    kind: 'foreground',
    stop: async () => sub.remove(),
  };
}

function startSimulated(): RunningSource {
  const sim = new Simulator(SAMPLE_ROUTE);
  const startedAt = Date.now();
  const id = setInterval(() => {
    const fix = sim.fixAt(((Date.now() - startedAt) / 1000) * config.demoSpeedup, startedAt);
    // Stamp with wall-clock time, as a real device would.
    if (fix) void handleFixes([{ ...fix, timestamp: Date.now() }]);
  }, 1_000);
  return { kind: 'simulated', stop: async () => clearInterval(id) };
}
