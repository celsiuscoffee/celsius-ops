// The Agents Leader's AL2 (birth kit § 2): for every agent × job, its level,
// what it did, how often a person had to correct it, and the north star:
// the share of work agents do on their own (items at L2 or L3). Every number
// comes from the run log (agent_run) and the decisions (agent_decision);
// a job with nothing recorded says so, never a made-up number. Pure; the
// rows are read in ./load.ts.
import type { AgentLevel } from "../core/proposal";
import { JOBS, jobKey, specOf, startLevel, type JobSpec } from "./jobs";
import { kitJob } from "./kit-jobs";

export type RunRow = { agent: string; job: string; status: "ok" | "held" | "failed" | "running"; items: number; at: string };
export type DecisionRow = { agent: string; job: string; action: string; material: boolean; byPerson: boolean; at: string };
export type JobLevels = Record<string, { level: AgentLevel; since: string; why: string }>;

export type JobScore = {
  key: string; agent: string; job: string; name: string;
  level: AgentLevel; ceiling: AgentLevel; since: string | null;
  runs: number; ok: number; held: number; failed: number; items: number; lastRun: string | null;
  /** outcomes scored against what was done (agent_decision "done") */
  scored: number; material: number;
  /** decisions a person made on its proposals (a tap in the Inbox) */
  touches: number;
  /** runs since the last material correction or failed run, newest first */
  cleanRuns: number;
};

export type Scoreboard = { since: string; jobs: JobScore[]; autonomyPct: number; atCeiling: number; items: number };

/**
 * AL2's checker (charter § 3, owners 29 Nov 2026): the board adds up before anything acts on it. Each job's runs hold
 * its ok, held and failed runs and its clean runs; no job sits above its ceiling; the totals are the jobs' sums and the
 * autonomy share is a share. A board that fails demotes nobody and is held for the owners. Pure.
 */
export function checkBoard(b: Scoreboard): string[] {
  const out: string[] = [];
  for (const j of b.jobs) {
    if (j.ok + j.held + j.failed > j.runs) out.push(`${j.key}: more runs counted ok, held or failed than it ran`);
    if (j.cleanRuns > j.runs) out.push(`${j.key}: more clean runs than runs`);
    if (j.material > j.scored) out.push(`${j.key}: more corrected outcomes than scored ones`);
    if ([j.runs, j.items, j.scored, j.touches].some((n) => !Number.isFinite(n) || n < 0)) out.push(`${j.key}: a count that is not a number`);
    if (ORDER_OF[j.level] > ORDER_OF[j.ceiling]) out.push(`${j.key}: at ${j.level}, above its ceiling ${j.ceiling}`);
  }
  const items = b.jobs.reduce((a, j) => a + j.items, 0);
  if (items !== b.items) out.push(`the items (${b.items}) are not the jobs' items added up (${items})`);
  if (!(b.autonomyPct >= 0 && b.autonomyPct <= 100)) out.push(`autonomy ${b.autonomyPct}% is not a share`);
  return out;
}
const ORDER_OF: Record<AgentLevel, number> = { L0: 0, L1: 1, L2: 2, L3: 3 };

/**
 * A job's level: what the owners or the Agents Leader set; else where it starts (./jobs.ts startLevel: L2 with a checker,
 * owner 29 Nov 2026), its birth kit's start, or its agent's birth level. An agent not born: L0.
 */
export function levelOf(levels: JobLevels, born: Record<string, AgentLevel>, agent: string, job: string): { level: AgentLevel; since: string | null } {
  const set = levels[jobKey(agent, job)];
  if (set) return { level: set.level, since: set.since };
  if (!born[agent]) return { level: "L0", since: null };
  return { level: startLevel(specOf(agent, job)) ?? kitJob(agent, job)?.start ?? born[agent], since: null };
}

export function scoreboard(runs: RunRow[], decisions: DecisionRow[], levels: JobLevels, born: Record<string, AgentLevel>, since: string, specs: JobSpec[] = JOBS): Scoreboard {
  const keys = new Set([...specs.map((s) => jobKey(s.agent, s.id)), ...runs.map((r) => jobKey(r.agent, r.job))]);
  const jobs: JobScore[] = [];
  for (const key of keys) {
    const [agent, job] = key.split("/");
    if (!born[agent]) continue;
    const spec = specOf(agent, job);
    const mine = runs.filter((r) => r.agent === agent && r.job === job && r.status !== "running").sort((a, b) => b.at.localeCompare(a.at));
    const dec = decisions.filter((d) => d.agent === agent && d.job === job);
    const scoredRows = dec.filter((d) => d.action === "done");
    // runs since the last miss: a failed run, or a material correction made after it
    const lastMiss = [...mine.filter((r) => r.status === "failed").map((r) => r.at), ...scoredRows.filter((d) => d.material).map((d) => d.at)].sort().pop() ?? null;
    const { level, since: levelSince } = levelOf(levels, born, agent, job);
    jobs.push({
      key, agent, job, name: spec?.name ?? kitJob(agent, job)?.name ?? job, level, ceiling: spec?.ceiling ?? kitJob(agent, job)?.ceiling ?? "L1", since: levelSince,
      runs: mine.length, ok: mine.filter((r) => r.status === "ok").length, held: mine.filter((r) => r.status === "held").length,
      failed: mine.filter((r) => r.status === "failed").length, items: mine.reduce((a, r) => a + r.items, 0), lastRun: mine[0]?.at ?? null,
      scored: scoredRows.length, material: scoredRows.filter((d) => d.material).length,
      touches: dec.filter((d) => d.byPerson).length,
      cleanRuns: lastMiss ? mine.filter((r) => r.at > lastMiss).length : mine.length,
    });
  }
  jobs.sort((a, b) => a.agent.localeCompare(b.agent) || a.job.localeCompare(b.job));
  const items = jobs.reduce((a, j) => a + j.items, 0);
  const onTheirOwn = jobs.filter((j) => j.level === "L2" || j.level === "L3").reduce((a, j) => a + j.items, 0);
  return {
    since, jobs, items,
    autonomyPct: items ? Math.round((onTheirOwn / items) * 1000) / 10 : 0,
    atCeiling: jobs.filter((j) => j.level === j.ceiling).length,
  };
}

/**
 * AL3: a job above L1 that had a material correction or a failed run since
 * its level was set drops one level at once (charter § 3: "demotion is
 * automatic and immediate"). At L1 a person already reviews every item, so
 * there is nothing to drop to.
 */
export function demotions(board: Scoreboard, runs: RunRow[], decisions: DecisionRow[]): { key: string; from: AgentLevel; to: AgentLevel; why: string }[] {
  const out: { key: string; from: AgentLevel; to: AgentLevel; why: string }[] = [];
  for (const j of board.jobs) {
    if (j.level !== "L2" && j.level !== "L3") continue;
    const since = j.since ?? board.since;
    const failed = runs.filter((r) => r.agent === j.agent && r.job === j.job && r.status === "failed" && r.at > since);
    const material = decisions.filter((d) => d.agent === j.agent && d.job === j.job && d.action === "done" && d.material && d.at > since);
    if (!failed.length && !material.length) continue;
    const to: AgentLevel = j.level === "L3" ? "L2" : "L1";
    out.push({
      key: j.key, from: j.level, to,
      why: [material.length ? `${material.length} material ${material.length === 1 ? "correction" : "corrections"}` : "", failed.length ? `${failed.length} failed ${failed.length === 1 ? "run" : "runs"}` : ""].filter(Boolean).join(" and ") + ` since it reached ${j.level}`,
    });
  }
  return out;
}

/** The scoreboard in a line for the Morning Brief ("Agents: 0% of 412 items on their own; 7 jobs at L1"). */
export function scoreboardLine(b: Scoreboard): string {
  const at = (l: AgentLevel) => b.jobs.filter((j) => j.level === l).length;
  const levels = (["L3", "L2", "L1", "L0"] as AgentLevel[]).filter((l) => at(l)).map((l) => `${at(l)} at ${l}`).join(", ");
  return b.items
    ? `Agents: ${b.autonomyPct}% of ${b.items.toLocaleString("en-MY")} items done on their own in 14 days; jobs ${levels || "none"}.`
    : `Agents: no work logged in 14 days yet; jobs ${levels || "none"}.`;
}
