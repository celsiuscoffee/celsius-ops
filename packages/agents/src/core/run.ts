// The job runtime: trigger → worker → verifier → proposals, with one run log
// row per run (agent_run, migration 20261218_agent_runtime; charter § 3 "every run
// leaves a log"). The verifier is the job's own written hard checks, run by
// the runtime after the worker and not by the worker itself: a proposal it
// fails is held, never offered as ready (charter principle 3).
import type { PrismaClient } from "@prisma/client";
import { withIssues, type Proposal } from "./proposal";
import { saveProposals, type StoreDb } from "./store";
import { pausedAgents } from "./pause";

export type RunStatus = "ok" | "held" | "failed";

export type AgentRun = {
  agent: string;
  /** the job id from the agent's birth kit ("AL1", "F1") */
  job: string;
  outletId?: string | null;
  startedAt: Date;
  status: RunStatus;
  items?: number;
  exceptions?: number;
  humanTouches?: number;
  model?: string | null;
  inputTokens?: number;
  outputTokens?: number;
  costRm?: number;
  /** the verifier checks that held it, in words */
  issues?: string[];
  note?: string | null;
};

/** Write one run row. Logging never fails the job it logs: a write that fails is reported, not thrown. */
export async function logRun(db: Pick<PrismaClient, "$queryRaw">, r: AgentRun, finishedAt = new Date()): Promise<string | null> {
  try {
    const rows = await db.$queryRaw<{ id: string }[]>`
      insert into agent_run (agent, job, outlet_id, started_at, finished_at, status, items, exceptions, human_touches,
        model, input_tokens, output_tokens, cost_rm, issues, note)
      values (${r.agent}, ${r.job}, ${r.outletId ?? null}, ${r.startedAt}, ${finishedAt}, ${r.status},
        ${r.items ?? 0}, ${r.exceptions ?? 0}, ${r.humanTouches ?? 0}, ${r.model ?? null},
        ${r.inputTokens ?? 0}, ${r.outputTokens ?? 0}, ${r.costRm ?? 0}, ${r.issues ?? []}::text[], ${r.note ?? null})
      returning id`;
    return rows[0]?.id ?? null;
  } catch (e) {
    console.error(`[agent_run] ${r.agent} ${r.job} not logged:`, (e as Error)?.message ?? e);
    return null;
  }
}

export type JobResult = {
  proposals: Proposal[];
  /** items the run worked on (lines, batches) */
  items?: number;
  /** what the run found and recorded besides its proposals ("2 prep lists scored") */
  note?: string | null;
  /** a job that knows better than its proposals' checks ("failed" when nothing could be written) */
  status?: RunStatus;
  /** exceptions and issues beyond its held proposals (lines held to count first, a write that failed) */
  exceptions?: number;
  issues?: string[];
  /** what the job hands back to the surface that woke it (the view it posts) */
  data?: unknown;
};

export type JobDef<Ctx> = {
  agent: string;
  /** the job id from the birth kit */
  id: string;
  /** does it run in this hour (Malaysian time); may read a setting (run times are the owners') */
  due: (now: Date, ctx: Ctx) => boolean | Promise<boolean>;
  /** a job that also runs between the hours: every this many minutes (the runner wakes every 10); others run on the hour's first wake only */
  everyMinutes?: number;
  run: (ctx: Ctx, now: Date) => Promise<JobResult>;
  /** the job's hard checks: the issues one proposal fails, in words */
  verify?: (p: Proposal) => string[];
};

/**
 * The lessons the owners kept for a job (the Agents Leader's AL5, AppConfig
 * "agents:lessons"), as one fact each: the runtime puts them on every
 * proposal the job makes, so the person deciding sees what earlier
 * corrections taught. Empty when none, or when they cannot be read.
 */
export async function keptLessons(db: Pick<PrismaClient, "$queryRaw">, agent: string, job: string): Promise<string[]> {
  try {
    const rows = await db.$queryRaw<{ value: unknown }[]>`select value from "AppConfig" where key = 'agents:lessons'`;
    const all = (rows[0]?.value ?? {}) as Record<string, { agent: string; job: string; text: string; keptBy: string }>;
    return Object.values(all).filter((l) => l.agent === agent && l.job === job).map((l) => `Lesson kept by ${l.keptBy}: ${l.text}`);
  } catch {
    return [];
  }
}

export type RunOutcome = { agent: string; job: string; status: RunStatus; proposals: number; held: number; stored: boolean; note: string | null; error?: string; data?: unknown };

/** Run one job: its worker, then its verifier on every proposal, then the store and the run log. */
export async function runJob<Ctx extends { db: StoreDb }>(job: JobDef<Ctx>, ctx: Ctx, now = new Date()): Promise<RunOutcome> {
  const startedAt = new Date();
  // a paused agent does no work; the held run is the proof a fire drill reads (./pause.ts)
  const paused = (await pausedAgents(ctx.db))[job.agent];
  if (paused) {
    await logRun(ctx.db, { agent: job.agent, job: job.id, startedAt, status: "held", items: 0, issues: ["paused"], note: "paused" });
    return { agent: job.agent, job: job.id, status: "held", proposals: 0, held: 0, stored: false, note: "paused" };
  }
  try {
    const out = await job.run(ctx, now);
    const lessons = out.proposals.length ? await keptLessons(ctx.db, job.agent, job.id) : [];
    const checked = out.proposals.map((p) => withIssues(lessons.length ? { ...p, facts: [...p.facts, ...lessons] } : p, job.verify?.(p) ?? []));
    const held = checked.filter((p) => (p.issues?.length ?? 0) > 0);
    const status: RunStatus = out.status ?? (held.length ? "held" : "ok");
    const issues = [...new Set([...held.flatMap((p) => p.issues ?? []), ...(out.issues ?? [])])];
    const runId = await logRun(ctx.db, {
      agent: job.agent, job: job.id, startedAt, status,
      items: out.items ?? checked.length, exceptions: held.length + (out.exceptions ?? 0), issues, note: out.note ?? null,
    });
    const saved = await saveProposals(ctx.db, checked, runId);
    if (saved.error) console.error(`[agent_proposal] ${job.agent} ${job.id} not stored:`, saved.error);
    return { agent: job.agent, job: job.id, status, proposals: checked.length, held: held.length, stored: !saved.error, note: out.note ?? null, data: out.data };
  } catch (e) {
    const error = (e as Error)?.message ?? String(e);
    await logRun(ctx.db, { agent: job.agent, job: job.id, startedAt, status: "failed", issues: [error] });
    return { agent: job.agent, job: job.id, status: "failed", proposals: 0, held: 0, stored: false, note: null, error };
  }
}
