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
