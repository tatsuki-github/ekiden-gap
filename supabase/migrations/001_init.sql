-- races
create table races (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category text not null check (category in ('male', 'female')),
  created_at timestamptz not null default now()
);

-- teams
create table teams (
  id uuid primary key default gen_random_uuid(),
  race_id uuid not null references races(id) on delete cascade,
  name text not null,
  display_order integer not null,
  created_at timestamptz not null default now()
);

create index teams_race_id_idx on teams(race_id);

-- observers (id is client-generated)
create table observers (
  id uuid primary key,
  race_id uuid not null references races(id) on delete cascade,
  name text not null,
  latitude double precision,
  longitude double precision,
  accuracy double precision,
  location_updated_at timestamptz,
  created_at timestamptz not null default now()
);

create index observers_race_id_idx on observers(race_id);

-- measurement_sessions
create table measurement_sessions (
  id uuid primary key default gen_random_uuid(),
  race_id uuid not null references races(id) on delete cascade,
  observer_id uuid not null references observers(id) on delete cascade,
  latitude double precision,
  longitude double precision,
  status text not null default 'measuring' check (status in ('measuring', 'completed')),
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create index measurement_sessions_race_id_idx on measurement_sessions(race_id);

-- measurement_records
create table measurement_records (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references measurement_sessions(id) on delete cascade,
  team_id uuid not null references teams(id) on delete cascade,
  measured_at_ms bigint not null,
  created_at timestamptz not null default now(),
  unique (session_id, team_id)
);

create index measurement_records_session_id_idx on measurement_records(session_id);

-- RLS
alter table races enable row level security;
alter table teams enable row level security;
alter table observers enable row level security;
alter table measurement_sessions enable row level security;
alter table measurement_records enable row level security;

create policy "anon_all_races" on races for all to anon, authenticated using (true) with check (true);
create policy "anon_all_teams" on teams for all to anon, authenticated using (true) with check (true);
create policy "anon_all_observers" on observers for all to anon, authenticated using (true) with check (true);
create policy "anon_all_measurement_sessions" on measurement_sessions for all to anon, authenticated using (true) with check (true);
create policy "anon_all_measurement_records" on measurement_records for all to anon, authenticated using (true) with check (true);

-- Realtime
alter publication supabase_realtime add table observers;
alter publication supabase_realtime add table measurement_sessions;
alter publication supabase_realtime add table measurement_records;
