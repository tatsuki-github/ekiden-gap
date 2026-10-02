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
