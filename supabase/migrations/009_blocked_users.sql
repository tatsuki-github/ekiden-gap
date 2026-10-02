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
