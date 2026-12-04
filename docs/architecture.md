# Architecture

This page explains how a raw GPS fix on the driver's phone becomes a smooth marker on the customer's map, and why each step exists.

## 1. The driver side

```
OS location ─▶ locationTask / watcher / simulator
                 │  LocationFix[]
                 ▼
              handleFixes()  (serialized, one at a time)
                 │
                 ├─ judgeFix()   drop invalid, inaccurate, stale, duplicate, out-of-order, jumps
                 ├─ shouldSend() throttle by profile, heartbeat when stationary
                 ├─ UploadQueue.enqueue()  persisted to SQLite-backed storage first
                 └─ UploadQueue.flush()    batches of 50, oldest first, backoff with jitter
                                    │
                                    ▼
                         rpc record_locations(trip, points)
```

### Location sources

`startSource()` in `src/features/driver/locationSource.ts` picks one of three:

| Source | When | Survives app close |
| --- | --- | --- |
| `background` | Development or store build, "Always" granted | Yes. Android shows a foreground service notification, iOS shows the blue indicator. |
| `foreground` | Expo Go, web, or only "While using" granted | No. The driver screen says so and offers to upgrade. |
| `simulated` | Demo mode | Not needed. Feeds the same pipeline with noisy fixes and a dead zone. |

The background task is defined at the top level of `src/features/driver/locationTask.ts` and imported first in the root layout, because the OS can start the app in the background only to deliver locations. Expo's docs require background location tasks to be defined in the top-level scope.

The task reads the active delivery from disk. If there is none, it stops location updates instead of reporting. Tracking a driver after a delivery ended is a privacy bug, so the default is off.

### Send profiles

| Profile | OS request | App sends at most | Heartbeat |
| --- | --- | --- | --- |
| Precise | best for navigation, 2 s or 5 m | every 2 s and 10 m | 20 s |
| Balanced | high accuracy, 5 s or 15 m | every 5 s and 25 m | 30 s |
| Battery saver | balanced accuracy, 15 s or 50 m, deferred 30 s | every 15 s and 75 m | 60 s |

Asking the OS for fewer, coarser fixes is what saves battery, because the GPS chip can sleep. The app-side throttle keeps radio use and database rows predictable whatever the OS delivers.

### Filtering

`judgeFix()` (`src/lib/tracking/fixes.ts`) returns a verdict for each fix:

- `invalid`: out of range, NaN, or exactly 0,0 (a common default when a device has no fix)
- `inaccurate`: accuracy radius above 65 m, typically a Wi-Fi or cell fallback
- `stale`: older than 2 minutes on the customer side, 10 minutes on the driver side (background batches can be deferred)
- `duplicate` and `out_of_order`: same time or earlier than the last accepted fix
- `jump`: implies more than 60 m/s after subtracting both fixes' accuracy radii, the classic multipath "teleport" near tall buildings

### The queue

`UploadQueue` (`src/lib/tracking/uploadQueue.ts`):

- persists every point before any network call
- sends oldest first in batches of 50, and removes a batch only after the server accepted it
- on failure, waits `random(0, min(60 s, 1 s × 2^attempt))` (full jitter), so a fleet leaving the same tunnel does not hit the server at once
- keeps at most 2,000 points and drops the oldest beyond that
- shares one flush between concurrent callers
- drops a batch the server refused for good (`RejectedBatchError`, mapped from Postgres error codes 42501 and 22023) instead of retrying it forever

Re-sending a batch after a lost response is safe: `trip_locations` is unique on `(trip_id, recorded_at)` and inserts use `on conflict do nothing`.

## 2. The database

`supabase/migrations/20261204000000_tracking.sql`

- `trips` and `trip_locations` with Row Level Security. Only the customer and the driver of a trip can read it.
- Clients cannot insert or update either table directly. Writes go through two `security definer` functions with `search_path = ''`:
  - `record_locations(trip, points)`: caller must be the assigned driver, trip must be active, at most 200 points, timestamps between one day ago and two minutes ahead.
  - `advance_trip(trip, next)`: the same state machine as `src/lib/tracking/trip.ts`, and it broadcasts the new status.
- A statement-level trigger on `trip_locations` broadcasts only the newest point per trip in each batch.
- `can_view_trip_topic()` plus a policy on `realtime.messages` lets only the two participants join the private topic `trip:<id>`. With *Allow public access* turned off in Realtime Settings, that policy is the only way in.
- `purge_old_locations(interval)` deletes history older than 30 days by default. It is not callable by clients; schedule it with pg_cron.

The 9 database tests in `supabase/tests/database_test.ts` run this exact migration on PGlite with a small stub of the Supabase `auth` and `realtime` schemas, and check each of these rules.

## 3. The customer side

```
Realtime 'position' ─▶ TripTracker.update(fix)
                         ├─ judgeFix() again (never trust the network either)
                         ├─ projectOntoRoute() with a segment hint (no jumping ahead on loops)
                         ├─ progress = max(previous, projected)  (noise never moves it back)
                         ├─ off route if offset > 60 m + accuracy → show raw position
                         └─ EtaEstimator: EMA of speed, floor speed, limited change per second
                                    │
                                    ▼
                         useAnimatedLatLng → TrackingMap
```

- `lastPosition()` loads the latest stored point first, so the map is never empty while waiting for the next broadcast.
- `signalQuality()` turns the age and accuracy of the last fix into Live, Weak or Lost, and the chip says how long ago the last update was.
- `useAnimatedLatLng` eases the marker over 900 ms, and snaps when the jump is large or Reduce Motion is on.

## 4. Demo mode

With no Supabase keys, `src/lib/services.ts` swaps in the demo source and backend. The simulator (`src/lib/demo/simulator.ts`) is deterministic (seeded PRNG), rides the sample route at e-bike speed, stops at lights, adds GPS noise and goes silent for 25 seconds of simulated time in a dead zone. The customer demo detects arrival with a geofence, as a real backend could. The driver demo has a *Simulate no network* switch that makes uploads fail, to show the queue fill and drain.

## 5. Things a real deployment adds

- A routing provider for `route_polyline` and for long-trip ETAs.
- A dispatcher service that creates trips and assigns drivers (clients cannot insert trips).
- Monitoring on `record_locations` error rates and queue sizes reported by the app.
- Live Activities on iOS for the customer, so the ETA is on the lock screen.
