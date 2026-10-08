-- Upgrade the shared schema to support main migrations 006-010.
set local search_path = ekiden, pg_catalog;

-- Link a browser/device identity to an observer within a race.
-- device_id is generated on the client and stored in a cookie.
create table device_observers (
  device_id uuid not null,
  race_id uuid not null references races(id) on delete cascade,
  observer_id uuid not null references observers(id) on delete cascade,
  user_agent text,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  primary key (device_id, race_id)
);

create index device_observers_observer_id_idx on device_observers(observer_id);
create index device_observers_race_id_idx on device_observers(race_id);

alter table device_observers enable row level security;

create policy "anon_all_device_observers"
  on device_observers
  for all
  to anon, authenticated
  using (true)
  with check (true);

-- Per-race presets for quick location / comment selection during measurement
create table race_presets (
  id uuid primary key default gen_random_uuid(),
  race_id uuid not null references races(id) on delete cascade,
  kind text not null check (kind in ('location', 'comment')),
  label text not null,
  display_order integer not null,
  created_at timestamptz not null default now()
);

create index race_presets_race_id_kind_idx on race_presets(race_id, kind);

alter table race_presets enable row level security;

create policy "anon_all_race_presets" on race_presets
  for all to anon, authenticated
  using (true)
  with check (true);

-- Global display name per browser/device (not per race)
create table device_profiles (
  device_id uuid primary key,
  name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table device_profiles enable row level security;

create policy "anon_all_device_profiles" on device_profiles
  for all to anon, authenticated
  using (true)
  with check (true);

-- Devices blocked by an admin (spam / abuse). Applies across all races.
create table blocked_devices (
  device_id uuid primary key,
  display_name text,
  blocked_by text not null,
  created_at timestamptz not null default now()
);

create index blocked_devices_created_at_idx on blocked_devices(created_at desc);

alter table blocked_devices enable row level security;

create policy "anon_all_blocked_devices"
  on blocked_devices
  for all
  to anon, authenticated
  using (true)
  with check (true);

-- Fallback when no device binding exists for an observer row.
create table blocked_observers (
  observer_id uuid primary key references observers(id) on delete cascade,
  display_name text,
  blocked_by text not null,
  created_at timestamptz not null default now()
);

alter table blocked_observers enable row level security;

create policy "anon_all_blocked_observers"
  on blocked_observers
  for all
  to anon, authenticated
  using (true)
  with check (true);

alter table ekiden.races
  add constraint races_participation_period_check
  check (
    participation_starts_at is null
    or participation_ends_at is null
    or participation_starts_at < participation_ends_at
  );

grant select, insert, update, delete on ekiden.device_observers, ekiden.race_presets,
  ekiden.device_profiles, ekiden.blocked_devices, ekiden.blocked_observers
  to anon, authenticated, service_role;
