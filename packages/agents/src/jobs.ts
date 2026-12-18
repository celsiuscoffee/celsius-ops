// Every job the agents run on the runtime, in one list for the runner
// (backoffice /api/cron/agents). A role's jobs join this list as the role is
// born from its birth kit (docs/agents/job-catalog.md). The Agents Leader
// came first (phase 2, 18 Dec 2026): scoreboard, promotions, lessons. The
// Forecaster followed the same day (F1, 5:00 AM).
import type { PrismaClient } from "@prisma/client";
import type { JobDef } from "./core/run";
import type { AgentLevel } from "./core/proposal";
import { AL2_JOB, AL4_JOB, AL5_JOB } from "./agents-leader/jobs-al";
import { F1_JOB } from "./forecaster/jobs";
import type { ForecastSales } from "./forecaster/load";

/**
 * born: from the role list (./roles.ts) when the caller leaves it out.
 * sales: the outlets' sales, which only Office can join (unified sales); the Forecaster reads them.
 */
export type AgentsCtx = { db: PrismaClient; born?: Record<string, AgentLevel>; names?: Record<string, string>; sales?: ForecastSales };

export const JOBS: JobDef<AgentsCtx>[] = [AL2_JOB, AL4_JOB, AL5_JOB, F1_JOB];

/**
 * The jobs due now (Malaysian time). The runner wakes every 10 minutes: an
 * hourly job runs on the hour's first wake only (minutes 0-9), a job with
 * `everyMinutes` on every wake that falls on its step. A job whose check
 * fails is left out and reported.
 */
export async function dueJobs(ctx: AgentsCtx, now = new Date(), jobs: JobDef<AgentsCtx>[] = JOBS): Promise<JobDef<AgentsCtx>[]> {
  const minute = now.getUTCMinutes();
  const due = await Promise.all(jobs.map(async (j) => {
    if (j.everyMinutes ? Math.floor(minute / 10) % Math.max(1, Math.round(j.everyMinutes / 10)) !== 0 : minute >= 10) return false;
    try { return await j.due(now, ctx); } catch (e) { console.error(`[agents] ${j.agent} ${j.id} due check failed:`, (e as Error)?.message ?? e); return false; }
  }));
  return jobs.filter((_, i) => due[i]);
}
