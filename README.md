<p align="center">
  <img src="docs/media/banner.png" alt="Waypoint, live delivery tracking for iOS, Android and web" width="100%">
</p>

<h1 align="center">Waypoint</h1>
<p align="center"><b>Live delivery tracking for iOS, Android and web</b></p>

<p align="center">
  <a href="https://github.com/techsavvysenior/expo-live-tracking/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/techsavvysenior/expo-live-tracking/actions/workflows/ci.yml/badge.svg"></a>
  <img alt="Expo SDK 58" src="https://img.shields.io/badge/Expo-SDK%2058-000020?logo=expo&logoColor=white">
  <img alt="TypeScript strict" src="https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white">
  <img alt="Supabase" src="https://img.shields.io/badge/Supabase-Realtime%20%2B%20RLS-3FCF8E?logo=supabase&logoColor=white">
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-blue"></a>
</p>

A production-style live tracking app built with **Expo (React Native)**, **Expo Router**, **react-native-maps** and **Supabase**. One app, two sides:

- **Customer**: a live map with the courier gliding along the route, a calm ETA that does not jump around, a delivery progress tracker and an honest signal indicator.
- **Driver**: one-tap status updates, location sharing that keeps working with the app in the background (Android foreground service, iOS background mode), three battery profiles and an offline queue that loses nothing in a dead zone.

It runs in **demo mode with zero setup**: a simulated courier rides a sample route through Midtown Manhattan, so you can try the whole flow in Expo Go, a simulator or a browser in a minute.

> This is a public sample project by Adil Hussain, written to show how I build location features in mobile apps. It is not client work, and the route and names in the demo are made up.

## See it in action

<table>
  <tr>
    <td width="40%" align="center"><img src="docs/media/demo.gif" alt="Opening a live order: the courier glides along the route, the traveled part fades and the ETA counts down" width="300"></td>
    <td>

**Open an order and follow the courier**

1. The marker glides between GPS updates and stays snapped to the route.
2. The traveled part of the route fades behind the courier.
3. The ETA counts down smoothly instead of jumping at every red light.

<sub>Recorded from the web build in demo mode. The tap is at real speed, the ride is sped up 5x for the GIF (the demo itself already runs six times faster than real time).</sub>

</td>
  </tr>
</table>

<p align="center">
  <img src="docs/media/screens.png" alt="Six screens: live map with ETA, dark mode, delivered with progress steps, the location disclosure, driver status and the offline queue" width="100%">
</p>

<sub>Screenshots are from the web build (`npx expo export --platform web`), which draws the route on a schematic street grid. On iOS and Android the same screens use Apple Maps and Google Maps through react-native-maps.</sub>

## What it shows

**Customer experience**
- The courier marker **glides** between updates instead of hopping, rotates with the heading, and snaps instead of gliding after a long gap so it never drives through buildings. Reduce Motion turns the glide off.
- Positions are **snapped to the route**, and progress never moves backwards because of GPS noise. If the driver leaves the route, the app switches to the raw position and says so.
- The **ETA** is smoothed (exponential moving average of speed, with a limit on how fast the number may change), so a red light does not turn "6 min" into "40 min".
- **Signal honesty**: "Live", "Weak signal, 25 s ago" or "Signal lost, last seen 2 min ago". A stale dot is never shown as live.
- Four-step progress (Pickup, On the way, Arrived, Delivered), haptics on arrival, a share link (`waypoint://track/<id>`), light and dark themes, screen-reader labels.

**Driver and location engineering**
- **Background location** with `expo-location` + `expo-task-manager`: a top-level task, an Android foreground service notification ("Sharing your location"), the iOS background indicator, and a fallback to a foreground watcher in Expo Go and on web.
- **Prominent disclosure** screen before the system prompts, written to Google Play's background location rules, then "While using" followed by the separate "Always" upgrade.
- **GPS filtering** before anything is sent: drops invalid and "null island" fixes, Wi-Fi fallbacks with poor accuracy, stale cached fixes, duplicates, out-of-order fixes and physically impossible jumps (with both fixes' error margins allowed for).
- **Three send profiles** (Precise, Balanced, Battery saver) that change both what the OS is asked for and what the app sends, with a heartbeat while stationary.
- **Offline-first upload queue**: every accepted point is written to disk before any network call, sent oldest first in batches, removed only after the server accepts it, retried with exponential backoff and full jitter, capped so a long offline stretch cannot fill the disk. Batches the server refuses for good (the trip already ended) are dropped instead of retried forever.
- The active delivery lives on disk, not only in React state, so the background task knows which trip it reports for and **stops itself** if there is none.

**Backend and security (Supabase)**
- Row Level Security: only the trip's customer and driver can read the trip or its locations.
- Drivers write locations only through `record_locations()`, which checks the caller is the assigned driver, the trip is active, the batch is at most 200 points and timestamps are sane. Re-sending a batch inserts nothing new (unique on trip and time), so retries are safe.
- Status changes go through `advance_trip()`, a state machine in SQL that matches the one in the app.
- **Private Realtime channels**: the database pushes the newest point of each batch to `trip:<id>` with `realtime.send()`, and a policy on `realtime.messages` lets only the two participants join. The driver app never opens a socket, so the background task needs only plain HTTPS.
- Location history is purged after 30 days (`purge_old_locations()`, schedule it with pg_cron).

## Quality

| Check | What runs |
| --- | --- |
| `npm run typecheck` | TypeScript strict, `noUncheckedIndexedAccess` |
| `npm run lint` | ESLint with the Expo config and React Hooks rules |
| `npm test` | 46 Jest tests: geodesy and polyline codec, route snapping (including looping routes), fix filter, send throttling, ETA smoothing, geofence hysteresis, trip state machine, upload queue (persistence, batching, backoff, permanent rejection, restart), the driver pipeline end to end, the tracker following a simulated courier to the door |
| `npm run test:db` | 9 Deno tests that **run the real migration on PGlite** and prove RLS, the driver-only write path, idempotent re-sends, time window checks, the state machine, Realtime topic authorization, newest-point broadcasts and retention |

All of it runs in GitHub Actions on every push (`.github/workflows/ci.yml`).

## Architecture

```mermaid
sequenceDiagram
  autonumber
  participant OS as iOS / Android location
  participant Task as Background task (driver)
  participant Q as Offline queue (SQLite)
  participant DB as Postgres (RLS)
  participant RT as Realtime (private channel)
  participant App as Customer app

  OS->>Task: batch of raw fixes (app may be closed)
  Task->>Task: filter (accuracy, age, jumps), throttle by profile
  Task->>Q: persist accepted points
  Q->>DB: rpc record_locations(trip, points) over HTTPS
  DB->>DB: check driver, status, time window, dedupe
  DB->>RT: realtime.send(newest point, 'position', 'trip:<id>')
  RT-->>App: broadcast to authorized participants only
  App->>App: snap to route, smooth ETA, glide marker
```

More detail, including the trade-offs behind each choice, is in [docs/architecture.md](docs/architecture.md).

## Quick start (demo mode, no keys)

```bash
git clone https://github.com/techsavvysenior/expo-live-tracking
cd expo-live-tracking
npm install
npx expo start        # press i, a or w, or scan the QR code with Expo Go
```

Open **Track an order** to watch the courier ride to the door (the demo runs six times faster than real time). Open **Deliver an order**, tap *Start pickup*, switch profiles, and turn on *Simulate no network* to watch points wait in the queue and catch up.

## Going live

1. Create a Supabase project, link it and apply the schema:
   ```bash
   npx supabase link --project-ref <ref>
   npx supabase db push
   ```
2. In **Realtime Settings**, turn off *Allow public access*, so only private channels (with the policy in the migration) are allowed.
3. Schedule retention: `select cron.schedule('purge-locations', '17 3 * * *', $$select public.purge_old_locations()$$);`
4. Copy `.env.example` to `.env` and add your project URL and publishable key. For Android builds, add a Google Maps key restricted to your package name.
5. Create a trip from your backend or the SQL editor (clients cannot insert trips):
   ```sql
   insert into public.trips (customer_id, driver_id, pickup_lat, pickup_lng, dropoff_lat, dropoff_lng,
                             pickup_label, dropoff_label, route_polyline, driver_name, vehicle)
   values ('<customer uuid>', '<driver uuid>', 40.7397, -74.0028, 40.7531, -73.9823,
           'Chelsea Kitchen', 'Home', '<encoded polyline from your routing API>', 'Maya', 'Blue e-bike');
   ```
6. Build a development build for background location: `npx expo run:ios` or `npx expo run:android` (or EAS Build). **Expo Go cannot run background location**; in Expo Go the driver side shares only while the app is open, and says so.

Sign-in uses a 6-digit email code, so it works the same on iOS, Android and web without deep-link setup.

### Store review notes

- **Google Play**: apps that request background location must show the in-app disclosure (included), complete the Location permissions declaration in Play Console and provide a short video of the feature in use. The foreground service type is location, which Android 14 requires.
- **App Store**: the permission strings in `app.json` explain why "Always" is needed, and the blue background indicator is on, so the driver can always see that sharing is active.

## Project structure

```
src/
  app/                      Screens: home, track/[id], drive/[id], drive/permission, sign-in
  components/map/           TrackingMap (react-native-maps) and TrackingMap.web (SVG), markers
  features/tracking/        useTripTracking, progress stepper, signal labels
  features/driver/          Background task, location sources, pipeline, session store, useDriverSession
  hooks/                    useAnimatedLatLng (marker glide), useNow
  lib/
    geo/                    Distance, bearing, polyline codec, route snapping
    tracking/               Fix filter, send profiles, ETA, geofence, trip state machine, upload queue, TripTracker
    data/                   TripSource / DriverBackend interfaces and the Supabase implementation
    demo/                   Sample route, deterministic courier simulator, demo backend
supabase/
  migrations/               Schema, RLS, record_locations, advance_trip, Realtime policy, retention
  tests/                    PGlite database tests
```

## Decisions and trade-offs

- **The database broadcasts, not the driver app.** A background task that keeps a WebSocket open is fragile on both platforms. Plain HTTPS calls survive app suspension, and the server stays the single source of truth.
- **Only the newest point per batch is broadcast.** After a dead zone the customer sees the courier jump to where they are now, not replay a minute of history.
- **Filtering happens on the device.** Bad fixes never cost battery, radio or rows.
- **Snapping needs a route.** Waypoint expects an encoded polyline from your routing provider (Google Directions, Mapbox, OSRM and others all return one). Without it the map falls back to a straight line and no snapping.
- **Demo mode uses the same code paths.** The simulator produces raw fixes with noise and a dead zone; they go through the same filter, tracker and queue as real GPS.

## Roadmap ideas

Live Activities on iOS and a live-update notification on Android for the customer, driver-side turn-by-turn handoff to Apple Maps or Google Maps, multi-stop routes, and server-side ETA from the routing provider for long trips.

## License

MIT. See [LICENSE](LICENSE).
