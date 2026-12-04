/**
 * Database tests: RLS, the driver RPCs, the trip state machine, database
 * broadcasts and Realtime topic authorization. Runs the real migration on
 * PGlite (Postgres in WebAssembly) with a small Supabase stub.
 *
 *   npm run test:db
 */
import { PGlite } from 'npm:@electric-sql/pglite@0.6';
import { deepStrictEqual as assertEquals, rejects as assertRejects } from 'node:assert/strict';

const CUSTOMER = '11111111-1111-4111-8111-111111111111';
const DRIVER = '22222222-2222-4222-8222-222222222222';
const STRANGER = '33333333-3333-4333-8333-333333333333';

const here = new URL('.', import.meta.url);
const read = (path: string) => Deno.readTextFileSync(new URL(path, here));

async function setup(status = 'to_dropoff') {
  const db = new PGlite();
  await db.exec(read('./supabase_stub.sql'));
  for (const f of [...Deno.readDirSync(new URL('../migrations/', here))].map((e) => e.name).sort()) {
    await db.exec(read(`../migrations/${f}`));
  }
  await db.exec(`insert into auth.users (id) values ('${CUSTOMER}'), ('${DRIVER}'), ('${STRANGER}')`);
  const { rows } = await db.query<{ id: string }>(
    `insert into public.trips (customer_id, driver_id, status, pickup_lat, pickup_lng, dropoff_lat, dropoff_lng)
     values ($1, $2, $3, 40.7397, -74.0028, 40.7531, -73.9823) returning id`,
    [CUSTOMER, DRIVER, status],
  );
  return { db, trip: rows[0]!.id };
}

async function as<T>(db: PGlite, user: string, fn: () => Promise<T>, topic = ''): Promise<T> {
  await db.exec(
    `set role authenticated; select set_config('request.jwt.claim.sub', '${user}', false); select set_config('realtime.topic', '${topic}', false);`,
  );
  try {
    return await fn();
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false); select set_config('realtime.topic', '', false);`);
  }
}

const point = (secondsAgo: number, lat = 40.745) => ({
  lat,
  lng: -73.99,
  accuracy: 8,
  speed: 7.5,
  heading: 30,
  recorded_at: new Date(Date.now() - secondsAgo * 1000).toISOString(),
});

Deno.test('only the customer and driver can see a trip', async () => {
  const { db } = await setup();
  for (const [user, expected] of [[CUSTOMER, 1], [DRIVER, 1], [STRANGER, 0]] as const) {
    const { rows } = await as(db, user, () => db.query('select id from public.trips'));
    assertEquals(rows.length, expected);
  }
});

Deno.test('the driver records a batch; re-sending it inserts nothing new', async () => {
  const { db, trip } = await setup();
  const batch = JSON.stringify([point(30), point(20), point(10)]);
  const first = await as(db, DRIVER, () => db.query<{ n: number }>('select public.record_locations($1, $2::jsonb) as n', [trip, batch]));
  const again = await as(db, DRIVER, () => db.query<{ n: number }>('select public.record_locations($1, $2::jsonb) as n', [trip, batch]));
  assertEquals([first.rows[0]!.n, again.rows[0]!.n], [3, 0]);

  const seen = await as(db, CUSTOMER, () => db.query('select * from public.trip_locations'));
  assertEquals(seen.rows.length, 3);
});

Deno.test('customers and strangers cannot record locations', async () => {
  const { db, trip } = await setup();
  const batch = JSON.stringify([point(5)]);
  await assertRejects(() => as(db, CUSTOMER, () => db.query('select public.record_locations($1, $2::jsonb)', [trip, batch])));
  await assertRejects(() => as(db, STRANGER, () => db.query('select public.record_locations($1, $2::jsonb)', [trip, batch])));
  await assertRejects(() => as(db, DRIVER, () => db.query(`insert into public.trip_locations (trip_id, lat, lng, accuracy, recorded_at) values ($1, 1, 1, 1, now())`, [trip])));
});

Deno.test('locations are refused once the trip is finished', async () => {
  const { db, trip } = await setup('delivered');
  await assertRejects(() => as(db, DRIVER, () => db.query('select public.record_locations($1, $2::jsonb)', [trip, JSON.stringify([point(5)])])));
});

Deno.test('points far in the past or future are dropped', async () => {
  const { db, trip } = await setup();
  const batch = JSON.stringify([point(60 * 60 * 48), point(-600), point(5)]);
  const { rows } = await as(db, DRIVER, () => db.query<{ n: number }>('select public.record_locations($1, $2::jsonb) as n', [trip, batch]));
  assertEquals(rows[0]!.n, 1);
});

Deno.test('a batch broadcasts only its newest point', async () => {
  const { db, trip } = await setup();
  await as(db, DRIVER, () => db.query('select public.record_locations($1, $2::jsonb)', [trip, JSON.stringify([point(30, 40.1), point(5, 40.9), point(15, 40.5)])]));
  const { rows } = await db.query<{ event: string; topic: string; lat: number }>(
    `select event, topic, (payload->>'lat')::float8 as lat from realtime.messages`,
  );
  assertEquals(rows, [{ event: 'position', topic: `trip:${trip}`, lat: 40.9 }]);
});

Deno.test('advance_trip follows the state machine and broadcasts the change', async () => {
  const { db, trip } = await setup('assigned');
  const advance = (next: string, user = DRIVER) =>
    as(db, user, () => db.query<{ s: string }>('select public.advance_trip($1, $2::public.trip_status) as s', [trip, next]));

  assertEquals((await advance('to_pickup')).rows[0]!.s, 'to_pickup');
  await assertRejects(() => advance('delivered')); // skipping steps
  await assertRejects(() => advance('at_pickup', CUSTOMER)); // not the driver
  for (const s of ['at_pickup', 'to_dropoff', 'arrived', 'delivered']) await advance(s);
  await assertRejects(() => advance('cancelled')); // finished trips stay finished

  const { rows } = await db.query<{ status: string }>(`select payload->>'status' as status from realtime.messages where event = 'status' order by id`);
  assertEquals(rows.map((r) => r.status), ['to_pickup', 'at_pickup', 'to_dropoff', 'arrived', 'delivered']);
});

Deno.test('only participants can receive the trip topic', async () => {
  const { db, trip } = await setup();
  await as(db, DRIVER, () => db.query('select public.record_locations($1, $2::jsonb)', [trip, JSON.stringify([point(5)])]));
  const topic = `trip:${trip}`;
  const visible = (user: string, t: string) =>
    as(db, user, () => db.query('select id from realtime.messages where topic = $1', [t]), t).then((r) => r.rows.length);

  assertEquals(await visible(CUSTOMER, topic), 1);
  assertEquals(await visible(DRIVER, topic), 1);
  assertEquals(await visible(STRANGER, topic), 0);
  assertEquals(await visible(CUSTOMER, 'trip:not-a-uuid'), 0);
});

Deno.test('purge_old_locations removes history past the retention window', async () => {
  const { db, trip } = await setup();
  await db.query(
    `insert into public.trip_locations (trip_id, lat, lng, accuracy, recorded_at) values
     ($1, 40.7, -74, 5, now() - interval '40 days'), ($1, 40.7, -74, 5, now() - interval '1 day')`,
    [trip],
  );
  const { rows } = await db.query<{ n: number }>('select public.purge_old_locations() as n');
  assertEquals(rows[0]!.n, 1);
  await assertRejects(() => as(db, DRIVER, () => db.query('select public.purge_old_locations()')));
});
