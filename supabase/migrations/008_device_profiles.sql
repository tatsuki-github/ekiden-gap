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
