-- Track live presence for measuring sessions
alter table measurement_sessions
  add column if not exists last_seen_at timestamptz not null default now();

update measurement_sessions
set last_seen_at = coalesce(completed_at, created_at)
where true;
