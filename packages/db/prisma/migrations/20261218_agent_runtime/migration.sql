-- 20261218_agent_runtime: the agents' runtime tables, ported from Gosamē
-- (gosame supabase migrations 124 and 126; docs/agents/agents-charter.md § 3).
--
--   agent_run       one row per run of a role's job: items, exceptions, cost, the checks that held it
--   agent_proposal  what a job proposed, as every surface shows it; open / held / decided / expired
--   agent_decision  what a person did with it, with the diff (the "material correction" levels read)
--
-- APPLIED to production (kqdcdhpnyuwrxqhbuyfl) 18 Dec 2026, 18:15 UTC, on Ammar's
-- go ("yes apply"), in one transaction from commit dd449ecd. Verified after: all
-- three tables exist with RLS on and 0 rows; all six indexes present; no policies.
-- Copy kept at supabase/migrations/112_agent_runtime.sql (applied-history trail).
-- Additive only: three new tables; nothing existing changed.
--
-- No Prisma model: read and written with $queryRaw / $executeRaw from
-- @celsius/agents (packages/agents/src/core/{run,store}.ts), like Gosamē.
-- RLS on with no policies: only the server (table owner) reads or writes.
-- No personal data beyond the deciding user's id.
--
-- Revert this migration:
--   drop table if exists agent_decision; drop table if exists agent_proposal; drop table if exists agent_run;

create table if not exists agent_run (
  id            uuid primary key default gen_random_uuid(),
  -- role key (packages/agents/src/roles.ts) and the job id from its birth kit ("SC1")
  agent         text not null,
  job           text not null,
  outlet_id     text,
  started_at    timestamptz not null default now(),
  finished_at   timestamptz,
  -- held = a checker stopped the output (or the role is paused); failed = the run broke
  status        text not null default 'running' check (status in ('running', 'ok', 'held', 'failed')),
  items         int not null default 0 check (items >= 0),
  exceptions    int not null default 0 check (exceptions >= 0),
  human_touches int not null default 0 check (human_touches >= 0),
  -- model use and its cost in RM, summed over the run's calls
  model         text,
  input_tokens  int not null default 0 check (input_tokens >= 0),
  output_tokens int not null default 0 check (output_tokens >= 0),
  cost_rm       numeric(10, 4) not null default 0 check (cost_rm >= 0),
  -- which checks failed, in words, when status = 'held'
  issues        text[] not null default '{}',
  note          text
);
create index if not exists agent_run_agent_job_started on agent_run (agent, job, started_at desc);
create index if not exists agent_run_started on agent_run (started_at desc);
alter table agent_run enable row level security;

create table if not exists agent_proposal (
  id          uuid primary key default gen_random_uuid(),
  -- one proposal per subject: "countgap:<outlet>:<day>"
  key         text not null unique,
  agent       text not null,
  job         text not null,
  outlet_id   text,
  level       text not null check (level in ('L0', 'L1', 'L2', 'L3')),
  -- open = waiting on a person; held = a checker stopped it; decided; expired = nobody answered in time
  status      text not null default 'open' check (status in ('open', 'held', 'decided', 'expired')),
  -- the proposal as every surface shows it: title, label, summary, facts, actions, decider
  body        jsonb not null,
  -- the structured plan a correction is measured against
  payload     jsonb,
  issues      text[] not null default '{}',
  run_id      uuid,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  expires_at  timestamptz
);
create index if not exists agent_proposal_agent_job_created on agent_proposal (agent, job, created_at desc);
create index if not exists agent_proposal_open on agent_proposal (status) where status in ('open', 'held');
alter table agent_proposal enable row level security;

create table if not exists agent_decision (
  id           uuid primary key default gen_random_uuid(),
  proposal_id  uuid not null references agent_proposal (id) on delete cascade,
  -- the button a person pressed ("approved", "handled", "rejected"), or "done"
  -- when the agent read what was really done from the records
  action       text not null,
  -- the user who decided; null when the agent read it from the records
  decided_by   text,
  decided_at   timestamptz not null default now(),
  done         jsonb,
  -- the diff: { material, changes: [{ what, proposed, done }] }
  correction   jsonb,
  material     boolean not null default false,
  note         text
);
create index if not exists agent_decision_proposal on agent_decision (proposal_id, decided_at desc);
create index if not exists agent_decision_decided on agent_decision (decided_at desc);
alter table agent_decision enable row level security;
