// The proposal store (agent_proposal, agent_decision: migration 20261218_agent_runtime).
// Ported from Gosamē's @gosame/agents core (docs/agents/agents-charter.md).
// Every write is best-effort and every read says when it could not read:
// an agent never fails its job because its record could not be written, and
// a surface falls back to working the proposal out live (the migration not
// applied yet, or the database is slow).
import type { PrismaClient } from "@prisma/client";
import { isHeld, type Decision, type Proposal } from "./proposal";

export type StoreDb = Pick<PrismaClient, "$queryRaw" | "$executeRaw">;

type Row = { key: string; agent: string; job: string; outlet_id: string | null; level: string; status: string; body: unknown; payload: unknown; issues: string[] | null; expires_at: Date | null; created_at?: Date | null };

const fromRow = (r: Row): Proposal & { status: string } => {
  const b = (r.body ?? {}) as Partial<Proposal>;
  return {
    title: "", label: "", summary: "", attention: "info", facts: [], decider: "", actions: [],
    ...b,
    key: r.key, agent: r.agent, job: r.job, outletId: r.outlet_id, level: r.level as Proposal["level"],
    payload: r.payload ?? undefined, issues: r.issues ?? [], expiresAt: r.expires_at?.toISOString() ?? null,
    // when it first arrived: the jobs don't set it, so an item read as new each time it was seen and sat under the newest
    // messages in its agent's chat (owner, 30 Nov 2026); the row's own first save says it
    since: b.since ?? r.created_at?.toISOString() ?? undefined,
    status: r.status,
  };
};

const bodyOf = (p: Proposal) => {
  const { key: _k, agent: _a, job: _j, outletId: _o, level: _l, payload: _p, issues: _i, expiresAt: _e, ...body } = p;
  return body;
};

/**
 * Save proposals, one per key. A proposal still open is refreshed; one a
 * person already decided is left as it was (the record of what they saw).
 */
export async function saveProposals(db: StoreDb, proposals: Proposal[], runId: string | null = null): Promise<{ saved: number; error: string | null }> {
  let saved = 0;
  try {
    for (const p of proposals) {
      saved += await db.$executeRaw`
        insert into agent_proposal (key, agent, job, outlet_id, level, status, body, payload, issues, run_id, expires_at)
        values (${p.key}, ${p.agent}, ${p.job}, ${p.outletId}, ${p.level}, ${isHeld(p) ? "held" : "open"},
          ${JSON.stringify(bodyOf(p))}::jsonb, ${p.payload === undefined ? null : JSON.stringify(p.payload)}::jsonb,
          ${p.issues ?? []}::text[], ${runId}::uuid, ${p.expiresAt ?? null}::timestamptz)
        on conflict (key) do update set
          level = excluded.level, status = excluded.status,
          -- the agent's own words (body.said) stay with the proposal through a rerun; they show only while they still
          -- match what it says (saidOf), and are written again when not (a surface writes body.said)
          body = case when agent_proposal.body ? 'said' and not (excluded.body ? 'said')
            then excluded.body || jsonb_build_object('said', agent_proposal.body->'said') else excluded.body end,
          payload = excluded.payload,
          issues = excluded.issues, run_id = excluded.run_id, expires_at = excluded.expires_at, updated_at = now()
        -- one that ran out unanswered (expireProposals) opens again only when its job asks again with a deadline still
        -- ahead: a new ask, while the record of the one that ran out stays as it was
        where agent_proposal.status in ('open', 'held')
          or (agent_proposal.status = 'expired' and excluded.expires_at is not null and excluded.expires_at > now())`;
    }
    return { saved, error: null };
  } catch (e) {
    return { saved, error: (e as Error)?.message ?? String(e) };
  }
}

/** The stored proposals for these keys; null when the store cannot be read. */
export async function proposalsByKey(db: StoreDb, keys: string[]): Promise<Map<string, Proposal & { status: string }> | null> {
  if (!keys.length) return new Map();
  try {
    const rows = await db.$queryRaw<Row[]>`
      select key, agent, job, outlet_id, level, status, body, payload, issues, expires_at, created_at
      from agent_proposal where key = any(${keys}::text[])`;
    return new Map(rows.map((r) => [r.key, fromRow(r)]));
  } catch (e) {
    console.error("[agent_proposal] could not be read:", (e as Error)?.message ?? e);
    return null;
  }
}

/** How long past its deadline an item waits before it is closed: a job that runs at least this often asks again first. */
export const EXPIRY_GRACE_MS = 6 * 3_600_000;

/**
 * Close every open or held item whose deadline passed more than `graceMs` ago as declined: status "expired". Nothing an agent proposed ever goes ahead because nobody answered
 * (charter § 3: "a card nobody answered is declined"), and it leaves every Inbox and count of what is
 * waiting. No decision row is written: nobody decided, and an agent's memory of people's answers stays theirs. A job
 * that asks again with a deadline still ahead opens it again (saveProposals). Returns how many it closed; null when
 * the store could not be written.
 */
export async function expireProposals(db: StoreDb, now = new Date(), graceMs = EXPIRY_GRACE_MS): Promise<number | null> {
  try {
    const cutoff = new Date(now.getTime() - graceMs);
    const n = await db.$executeRaw`
      update agent_proposal set status = 'expired', updated_at = now()
      where status in ('open', 'held') and expires_at is not null and expires_at <= ${cutoff}`;
    return n;
  } catch (e) {
    console.error("[agent_proposal] expiry not written:", (e as Error)?.message ?? e);
    return null;
  }
}

/**
 * Record a decision on a stored proposal and close it. A key with no stored
 * proposal is not an agent's (or the store is not there yet): nothing is
 * written and `recorded` is false.
 */
export async function recordDecision(db: StoreDb, d: Decision): Promise<{ recorded: boolean; error: string | null }> {
  try {
    const n = await db.$executeRaw`
      with p as (
        update agent_proposal set status = 'decided', updated_at = now()
        where key = ${d.key} returning id
      )
      insert into agent_decision (proposal_id, action, decided_by, done, correction, material, note)
      select p.id, ${d.action}, ${d.by}, ${d.done === undefined ? null : JSON.stringify(d.done)}::jsonb,
        ${d.correction ? JSON.stringify(d.correction) : null}::jsonb, ${d.correction?.material ?? false}, ${d.note ?? null}
      from p`;
    return { recorded: n > 0, error: null };
  } catch (e) {
    return { recorded: false, error: (e as Error)?.message ?? String(e) };
  }
}

/**
 * Record a step a person took on a stored proposal that keeps it open: the case moves on and still waits on a later
 * decision (Talent T10's Draft: the letter is drafted, and nothing goes out until an owner taps Issue). Only an
 * open or held proposal takes a step; `recorded` is false otherwise.
 */
export async function recordStep(db: StoreDb, d: Decision): Promise<{ recorded: boolean; error: string | null }> {
  try {
    const n = await db.$executeRaw`
      insert into agent_decision (proposal_id, action, decided_by, done, correction, material, note)
      select p.id, ${d.action}, ${d.by}, ${d.done === undefined ? null : JSON.stringify(d.done)}::jsonb,
        ${d.correction ? JSON.stringify(d.correction) : null}::jsonb, ${d.correction?.material ?? false}, ${d.note ?? null}
      from agent_proposal p where p.key = ${d.key} and p.status in ('open', 'held')`;
    return { recorded: n > 0, error: null };
  } catch (e) {
    return { recorded: false, error: (e as Error)?.message ?? String(e) };
  }
}

/** Keys among these that already carry a decision with this action ("done" = scored). */
export async function decidedKeys(db: StoreDb, keys: string[], action: string): Promise<Set<string> | null> {
  if (!keys.length) return new Set();
  try {
    const rows = await db.$queryRaw<{ key: string }[]>`
      select distinct p.key from agent_proposal p join agent_decision d on d.proposal_id = p.id
      where p.key = any(${keys}::text[]) and d.action = ${action}`;
    return new Set(rows.map((r) => r.key));
  } catch (e) {
    console.error("[agent_decision] could not be read:", (e as Error)?.message ?? e);
    return null;
  }
}

/**
 * One job's decisions with this action, newest first: whether each was a
 * material correction (the job's record, e.g. the Buyer's drafts sent as
 * drafted). Null when the store cannot be read.
 */
export async function jobDecisions(db: StoreDb, agent: string, job: string, action: string, limit = 100): Promise<{ material: boolean; at: string }[] | null> {
  try {
    const rows = await db.$queryRaw<{ material: boolean; decided_at: Date }[]>`
      select d.material, d.decided_at from agent_decision d join agent_proposal p on p.id = d.proposal_id
      where p.agent = ${agent} and p.job = ${job} and d.action = ${action}
      order by d.decided_at desc limit ${limit}`;
    return rows.map((r) => ({ material: r.material, at: r.decided_at.toISOString() }));
  } catch (e) {
    console.error("[agent_decision] could not be read:", (e as Error)?.message ?? e);
    return null;
  }
}

/** One job's stored proposals made since `since`, newest first; null when the store cannot be read. */
export async function proposalsByJob(db: StoreDb, agent: string, job: string, since: Date): Promise<(Proposal & { status: string })[] | null> {
  try {
    const rows = await db.$queryRaw<Row[]>`
      select key, agent, job, outlet_id, level, status, body, payload, issues, expires_at, created_at
      from agent_proposal where agent = ${agent} and job = ${job} and created_at >= ${since} order by created_at desc`;
    return rows.map(fromRow);
  } catch (e) {
    console.error("[agent_proposal] could not be read:", (e as Error)?.message ?? e);
    return null;
  }
}
