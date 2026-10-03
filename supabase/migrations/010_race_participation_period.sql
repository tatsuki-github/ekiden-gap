-- Optional measurement window for a race (hour precision on the client).
-- When set, the race remains visible outside the window but measurement is blocked.
alter table races
  add column participation_starts_at timestamptz,
  add column participation_ends_at timestamptz;

alter table races
  add constraint races_participation_period_check
  check (
    participation_starts_at is null
    or participation_ends_at is null
    or participation_starts_at < participation_ends_at
  );
