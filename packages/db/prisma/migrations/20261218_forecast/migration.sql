-- 20261218_forecast: the Forecaster's record, ported from Gosamē (gosame
-- supabase migration 121; docs/agents/forecaster/birth-kit.md).
--
--   forecast_run          one outlet, one target day, made at one time; never overwritten
--   forecast_line         the numbers: a whole-day measure, an hour, or a dish
--   forecast_score        the next morning's score against what happened and the baseline
--   forecast_unusual_day  days the averages leave out, each with its reason and who decided
--
-- NOT APPLIED yet: needs Ammar's go (CLAUDE.md hard rule 6).
-- Additive only: four new tables; nothing existing changed.
--
-- No Prisma model: read and written with $queryRaw / $executeRaw from
-- @celsius/agents (packages/agents/src/forecaster/run.ts), like Gosamē.
-- RLS on with no policies: only the server (table owner) reads or writes.
-- No personal data: outlet ids, dates and numbers, plus the deciding user's id
-- on an unusual day.
--
-- Revert this migration:
--   drop table if exists forecast_unusual_day; drop table if exists forecast_score; drop table if exists forecast_line; drop table if exists forecast_run;

-- one run = one outlet, one target day, made at one time
create table if not exists forecast_run (
  id              uuid primary key default gen_random_uuid(),
  outlet_id       text not null references "Outlet"(id),
  for_date        date not null,                 -- the day forecast (MYT)
  made_at         timestamptz not null default now(),
  horizon         int not null,                  -- days ahead of the last day of history (1 = tomorrow)
  method          text not null,                 -- weekday-damped | baseline
  method_version  text not null,                 -- the engine version, so a change of method is visible
  confidence      text not null check (confidence in ('sure', 'fairly sure', 'early sign')),
  issues          jsonb not null default '[]',   -- the verifier's hard-check failures; non-empty = blocked
  published       boolean not null default false,-- passed the verifier (the publish gate is per user, on read)
  notes           jsonb not null default '[]'
);
create index if not exists forecast_run_outlet_date on forecast_run (outlet_id, for_date, made_at desc);
alter table forecast_run enable row level security;

-- the numbers: a whole-day measure (hour and dish null), an hour, or a dish
create table if not exists forecast_line (
  run_id   uuid not null references forecast_run(id) on delete cascade,
  measure  text not null check (measure in ('demand', 'seated', 'revenue', 'hourly_demand', 'hourly_seated', 'dish')),
  hour     smallint check (hour between 0 and 23),
  dish     text,
  point    numeric(12,2) not null,
  low      numeric(12,2),
  high     numeric(12,2)
);
create index if not exists forecast_line_run on forecast_line (run_id);
alter table forecast_line enable row level security;

-- the next morning's score against what happened and against the baseline
create table if not exists forecast_score (
  id        uuid primary key default gen_random_uuid(),
  outlet_id text not null references "Outlet"(id),
  for_date  date not null,
  horizon   int not null,
  measure   text not null,
  actual    numeric(12,2) not null,
  forecast  numeric(12,2) not null,
  low       numeric(12,2),
  high      numeric(12,2),
  baseline  numeric(12,2),                       -- same weekday last time; null before one exists
  in_range  boolean not null,
  scored_at timestamptz not null default now(),
  unique (outlet_id, for_date, horizon, measure)
);
alter table forecast_score enable row level security;

-- days the averages leave out, each with its reason and who decided
create table if not exists forecast_unusual_day (
  outlet_id text not null references "Outlet"(id),
  day       date not null,
  reason    text not null,                       -- "launch promo", "closed for renovation"
  set_by    text not null,                       -- a user id, or 'forecaster' for its own proposals
  set_at    timestamptz not null default now(),
  primary key (outlet_id, day)
);
alter table forecast_unusual_day enable row level security;
