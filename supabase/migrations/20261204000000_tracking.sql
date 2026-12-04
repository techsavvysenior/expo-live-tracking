-- Waypoint: live delivery tracking
--
-- Security model
-- * A trip has one customer and one driver. Only they can read it or its locations.
-- * Only the assigned driver can add locations, and only while the trip is active.
-- * Status changes go through advance_trip(), which enforces the same state machine
--   as src/lib/tracking/trip.ts.
-- * Clients never broadcast. The database pushes updates to the private Realtime
--   topic `trip:<id>` with realtime.send(), so a driver app running in the
--   background only needs plain HTTPS calls.
-- * Raw location history is deleted after 30 days (purge_old_locations).

create type public.trip_status as enum ('assigned', 'to_pickup', 'at_pickup', 'to_dropoff', 'arrived', 'delivered', 'cancelled');

create table public.trips (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references auth.users (id) on delete cascade,
  driver_id uuid not null references auth.users (id) on delete cascade,
  status public.trip_status not null default 'assigned',
  pickup_lat double precision not null check (pickup_lat between -90 and 90),
  pickup_lng double precision not null check (pickup_lng between -180 and 180),
  dropoff_lat double precision not null check (dropoff_lat between -90 and 90),
  dropoff_lng double precision not null check (dropoff_lng between -180 and 180),
  pickup_label text not null default 'Pickup',
  dropoff_label text not null default 'Drop-off',
  -- Encoded polyline (precision 5) from your routing provider.
  route_polyline text,
  driver_name text not null default 'Your driver',
  vehicle text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (customer_id <> driver_id)
);
create index trips_customer_idx on public.trips (customer_id, created_at desc);
create index trips_driver_idx on public.trips (driver_id, created_at desc);

alter table public.trips enable row level security;
create policy "trips: participants can read" on public.trips
  for select to authenticated
  using ((select auth.uid()) in (customer_id, driver_id));
-- Trips are created by your backend (service role). Users change them only through advance_trip().
revoke insert, update, delete on public.trips from authenticated, anon;

create table public.trip_locations (
  id bigint generated always as identity primary key,
  trip_id uuid not null references public.trips (id) on delete cascade,
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  accuracy real not null check (accuracy >= 0),
  speed real,
  heading real,
  recorded_at timestamptz not null,
  received_at timestamptz not null default now(),
  -- Re-sent batches (lost responses, retries) are ignored instead of duplicated.
  unique (trip_id, recorded_at)
);
create index trip_locations_trip_time_idx on public.trip_locations (trip_id, recorded_at desc);

alter table public.trip_locations enable row level security;
create policy "locations: participants can read" on public.trip_locations
  for select to authenticated
  using (exists (
    select 1 from public.trips t
    where t.id = trip_id and (select auth.uid()) in (t.customer_id, t.driver_id)
  ));
revoke insert, update, delete on public.trip_locations from authenticated, anon;

-- ---------------------------------------------------------------------------
-- Driver API
-- ---------------------------------------------------------------------------

-- Accepts a batch of fixes from the driver app. Returns how many were new.
-- points: [{ "lat": .., "lng": .., "accuracy": .., "speed": .., "heading": .., "recorded_at": "ISO" }, ...]
create or replace function public.record_locations(p_trip uuid, p_points jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status public.trip_status;
  v_inserted integer;
begin
  select status into v_status
    from public.trips
   where id = p_trip and driver_id = (select auth.uid());

  if not found then
    raise exception 'trip not found' using errcode = '42501';
  end if;
  if v_status not in ('to_pickup', 'at_pickup', 'to_dropoff', 'arrived') then
    raise exception 'trip is not active' using errcode = '22023';
  end if;
  if jsonb_typeof(p_points) <> 'array' or jsonb_array_length(p_points) > 200 then
    raise exception 'points must be an array of at most 200 items' using errcode = '22023';
  end if;

  insert into public.trip_locations (trip_id, lat, lng, accuracy, speed, heading, recorded_at)
  select p_trip, (pt->>'lat')::float8, (pt->>'lng')::float8, (pt->>'accuracy')::float4,
         nullif(pt->>'speed', '')::float4, nullif(pt->>'heading', '')::float4, (pt->>'recorded_at')::timestamptz
    from jsonb_array_elements(p_points) pt
   where (pt->>'recorded_at')::timestamptz between now() - interval '1 day' and now() + interval '2 minutes'
  on conflict (trip_id, recorded_at) do nothing;

  get diagnostics v_inserted = row_count;
  return v_inserted;
end;
$$;

-- Moves a trip to its next status. Mirrors NEXT in src/lib/tracking/trip.ts.
create or replace function public.advance_trip(p_trip uuid, p_next public.trip_status)
returns public.trip_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_current public.trip_status;
  v_allowed boolean;
begin
  select status into v_current
    from public.trips
   where id = p_trip and driver_id = (select auth.uid())
   for update;

  if not found then
    raise exception 'trip not found' using errcode = '42501';
  end if;

  v_allowed := case v_current
    when 'assigned'   then p_next in ('to_pickup', 'cancelled')
    when 'to_pickup'  then p_next in ('at_pickup', 'cancelled')
    when 'at_pickup'  then p_next in ('to_dropoff', 'cancelled')
    when 'to_dropoff' then p_next in ('arrived', 'cancelled')
    when 'arrived'    then p_next = 'delivered'
    else false
  end;

  if not v_allowed then
    raise exception 'cannot move trip from % to %', v_current, p_next using errcode = '22023';
  end if;

  update public.trips set status = p_next, updated_at = now() where id = p_trip;
  perform realtime.send(
    jsonb_build_object('status', p_next, 'at', now()),
    'status',
    'trip:' || p_trip::text,
    true
  );
  return p_next;
end;
$$;

revoke execute on function public.record_locations(uuid, jsonb) from public, anon;
revoke execute on function public.advance_trip(uuid, public.trip_status) from public, anon;
grant execute on function public.record_locations(uuid, jsonb) to authenticated;
grant execute on function public.advance_trip(uuid, public.trip_status) to authenticated;

-- One broadcast per batch: only the newest point of each trip is pushed live.
create or replace function public.broadcast_latest_location()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
begin
  for r in
    select distinct on (trip_id) trip_id, lat, lng, accuracy, speed, heading, recorded_at
      from new_rows
     order by trip_id, recorded_at desc
  loop
    perform realtime.send(
      jsonb_build_object('lat', r.lat, 'lng', r.lng, 'accuracy', r.accuracy, 'speed', r.speed,
                         'heading', r.heading, 'recorded_at', r.recorded_at),
      'position',
      'trip:' || r.trip_id::text,
      true
    );
  end loop;
  return null;
end;
$$;

create trigger trip_locations_broadcast
  after insert on public.trip_locations
  referencing new table as new_rows
  for each statement execute function public.broadcast_latest_location();

-- ---------------------------------------------------------------------------
-- Realtime authorization: only the trip's customer and driver may join `trip:<id>`.
-- ---------------------------------------------------------------------------
create or replace function public.can_view_trip_topic(p_topic text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.trips t
     where p_topic ~ '^trip:[0-9a-f-]{36}$'
       and t.id = substring(p_topic from 6)::uuid
       and (select auth.uid()) in (t.customer_id, t.driver_id)
  );
$$;

create policy "trip participants receive trip broadcasts" on realtime.messages
  for select to authenticated
  using (realtime.messages.extension = 'broadcast' and public.can_view_trip_topic((select realtime.topic())));

-- ---------------------------------------------------------------------------
-- Retention
-- ---------------------------------------------------------------------------
create or replace function public.purge_old_locations(p_keep interval default interval '30 days')
returns integer
language sql
security definer
set search_path = ''
as $$
  with gone as (delete from public.trip_locations where recorded_at < now() - p_keep returning 1)
  select count(*)::int from gone;
$$;
revoke execute on function public.purge_old_locations(interval) from public, anon, authenticated;
-- Schedule daily with pg_cron, for example:
--   select cron.schedule('purge-locations', '17 3 * * *', $$select public.purge_old_locations()$$);
