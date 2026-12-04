import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';

import { fromLocationObject, getActiveSession, handleFixes, LOCATION_TASK } from './session';

/**
 * Background location task. Expo requires tasks to be defined in the global
 * scope, so the root layout imports this file before anything renders. When
 * the OS relaunches the app in the background to deliver locations, this
 * definition is what receives them.
 */
TaskManager.defineTask<{ locations: Location.LocationObject[] }>(LOCATION_TASK, async ({ data, error }) => {
  if (error) {
    console.warn('[waypoint] location task error', error.message);
    return;
  }
  // No active delivery means nothing should be tracking. Stop rather than report.
  if (!getActiveSession()) {
    if (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK).catch(() => false)) {
      await Location.stopLocationUpdatesAsync(LOCATION_TASK);
    }
    return;
  }
  await handleFixes((data?.locations ?? []).map(fromLocationObject)).catch((e: Error) => {
    console.warn('[waypoint] could not process locations', e.message);
  });
});
