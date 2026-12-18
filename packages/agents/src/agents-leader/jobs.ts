// Every job the agents hold, with what the charter's levels are checked
// against (docs/agents/agents-charter.md § 3): its ceiling (how far it may
// ever go, set by how reversible a mistake is), whether an independent
// verifier gates its writes, and the window a promotion needs: low-volume
// jobs a run of clean runs, high-volume jobs a count of items at a rate.
// The facts are each agent's birth kit's; the Agents Leader reads them.
import type { AgentLevel } from "../core/proposal";

export type JobSpec = {
  agent: string;
  id: string;
  name: string;
  /** the highest level the job may ever reach */
  ceiling: AgentLevel;
  /** an independent verifier gates every write (charter: required for L2) */
  verifier: boolean;
  /** how the job proves itself: N clean runs in a row, or N items at a rate */
  window: { kind: "runs"; n: number } | { kind: "items"; n: number; rate: number };
  /** what it needs before it can work on its own (L2), in words; empty when nothing structural is missing */
  missing: string[];
  /**
   * What it needs only to be graded, for L3, not to work (owner, 29 Nov 2026: "anything that hold those jobs at L1 that
   * can be ignored or find a way out, so that dont really depends on human only"): a record people keep that its work
   * is scored against.
   */
  toScore?: string[];
  /**
   * The level it starts at when nothing has been set (owner, 29 Nov 2026: "perhaps we should birth all agent at L2 by
   * default..?"): L2 when its checker exists and nothing structural is missing (startLevel), else its agent's birth level;
   * set here when a job's own case says otherwise.
   */
  startsAt?: AgentLevel;
  /** at L2 and L3, the button the agent presses itself on an item its checker passed (Office's autopilot); none: people still press it */
  go?: string;
  /** "info": it presses only the items that say nothing is off (attention info); a warning stays for people */
  goWhen?: "info";
  /** how far back the autopilot reads its open items, in days (7 when unset): a lesson waits for its 28-day window */
  lookBackDays?: number;
};

export const JOBS: JobSpec[] = [
  // Celsius (18 Dec 2026): each role's jobs join this list as the role is ported from Gosamē (docs/agents/job-catalog.md)
  { agent: "agents-leader", id: "AL2", name: "Scoreboard", ceiling: "L3", verifier: true, window: { kind: "runs", n: 14 }, missing: [] },
  { agent: "agents-leader", id: "AL4", name: "Promotions and fortnightly review", ceiling: "L2", verifier: false, window: { kind: "runs", n: 4 }, missing: [] },
  { agent: "agents-leader", id: "AL5", name: "Corrections into lessons", ceiling: "L3", verifier: true, window: { kind: "runs", n: 28 }, missing: [], go: "approve", goWhen: "info", lookBackDays: 28 },
];

export const jobKey = (agent: string, id: string) => `${agent}/${id}`;

/** Money never runs on its own until the owner sets the limit (charter § 3): these agents' jobs stay at L1 or below. */
export const MONEY_AGENTS = new Set(["payables"]);

/**
 * Where a job starts when nothing has been set (owner, 29 Nov 2026: born at L2 by default): its own startsAt; else L2
 * when an independent checker gates its writes, nothing structural is missing and its ceiling allows it; else null
 * (its agent's birth level, or its birth kit's start, applies). Never above its ceiling; money stays at L1.
 */
export function startLevel(spec: JobSpec | null): AgentLevel | null {
  if (!spec) return null;
  const want = spec.startsAt ?? (spec.verifier && !spec.missing.length && !levelAbove("L2", spec.ceiling) ? "L2" : null);
  if (!want) return null;
  if (MONEY_AGENTS.has(spec.agent) && levelAbove(want, "L1")) return "L1";
  return levelAbove(want, spec.ceiling) ? spec.ceiling : want;
}
export const specOf = (agent: string, id: string) => JOBS.find((j) => j.agent === agent && j.id === id) ?? null;

const ORDER: AgentLevel[] = ["L0", "L1", "L2", "L3"];
export const levelUp = (l: AgentLevel): AgentLevel => ORDER[Math.min(3, ORDER.indexOf(l) + 1)];
export const levelDown = (l: AgentLevel): AgentLevel => ORDER[Math.max(0, ORDER.indexOf(l) - 1)];
export const levelAbove = (a: AgentLevel, b: AgentLevel) => ORDER.indexOf(a) > ORDER.indexOf(b);
