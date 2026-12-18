// The Agents Leader's AL4 (birth kit § 2): every other Monday, one card per
// born agent with each job's evidence and a recommendation. Since 29 Nov 2026
// (owner: "how about we expedite the agent's promotion? agent leader can do it
// & decide right") it promotes on its own, checked every morning, once every
// written condition holds (autoPromotions), and tells the owners on a card with
// Undo; its own jobs and money still wait for the owners. A job is ready for the next
// level only when every written condition holds: below its ceiling, an
// independent verifier, nothing structural missing, outcomes scored, and
// its window of clean runs met. Otherwise it holds, and the card says what
// is missing. Pure.
import type { Proposal } from "../core/proposal";
import { MONEY_AGENTS, levelUp, specOf } from "./jobs";
import type { JobLevels, JobScore, Scoreboard } from "./scoreboard";

export const REVIEW_KEY = (agent: string, ymd: string) => `alreview:${agent}:${ymd}`;

export type Verdict = { job: string; name: string; level: string; recommend: "promote" | "hold"; to: string | null; why: string[] };

export function verdictFor(j: JobScore): Verdict {
  const spec = specOf(j.agent, j.job);
  const why: string[] = [];
  if (j.level === j.ceiling) why.push(`already at its ceiling (${j.ceiling})`);
  if (!spec?.verifier) why.push("no independent verifier gates its writes yet");
  // L2 needs only what working on its own needs; L3 also what grading it needs (toScore)
  for (const m of [...(spec?.missing ?? []), ...(levelUp(j.level) === "L3" ? spec?.toScore ?? [] : [])]) why.push(`needs ${m}`);
  if (!j.scored) why.push("no outcome scored yet against what was really done");
  const n = spec?.window.kind === "runs" ? spec.window.n : null;
  if (n != null && j.cleanRuns < n) why.push(`${j.cleanRuns} of ${n} clean runs`);
  if (spec?.window.kind === "items") why.push("its item window is not measured yet");
  const promote = !why.length;
  return { job: j.job, name: j.name, level: j.level, recommend: promote ? "promote" : "hold", to: promote ? levelUp(j.level) : null, why };
}

/** One condition for a job's next level, as a checklist line (an agent's profile in Office). */
export type NextStep = { label: string; done: boolean };

/**
 * The same conditions as verdictFor, written as a checklist a person scans
 * (owner, 30 Oct 2026, on the profile: "too many text … easier to understand
 * / scan"): what is met and what is still missing for the next level. Empty,
 * with `to` null, when the job is at its ceiling.
 */
export function nextSteps(j: JobScore): { to: string | null; steps: NextStep[] } {
  if (j.level === j.ceiling) return { to: null, steps: [] };
  const spec = specOf(j.agent, j.job);
  const steps: NextStep[] = [];
  const n = spec?.window.kind === "runs" ? spec.window.n : null;
  if (n != null) steps.push({ label: `${Math.min(j.cleanRuns, n)} of ${n} clean runs in a row`, done: j.cleanRuns >= n });
  if (spec?.window.kind === "items") steps.push({ label: "Its work measured item by item", done: false });
  steps.push({ label: "An independent check before its work goes out", done: !!spec?.verifier });
  steps.push({ label: "Results scored against what really happened", done: j.scored > 0 });
  for (const m of [...(spec?.missing ?? []), ...(levelUp(j.level) === "L3" ? spec?.toScore ?? [] : [])]) steps.push({ label: m.charAt(0).toUpperCase() + m.slice(1), done: false });
  return { to: levelUp(j.level), steps };
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

export function reviewProposals(board: Scoreboard, names: Record<string, string>, ymd: string): Proposal[] {
  const agents = [...new Set(board.jobs.map((j) => j.agent))];
  return agents.map((agent) => {
    const jobs = board.jobs.filter((j) => j.agent === agent);
    const verdicts = jobs.map(verdictFor);
    const up = verdicts.filter((v) => v.recommend === "promote");
    return {
      key: REVIEW_KEY(agent, ymd), agent: "agents-leader", job: "AL4", outletId: null, level: "L1",
      title: names[agent] ?? agent, label: "Fortnightly review",
      summary: up.length ? `Promote ${up.map((v) => `${v.job} to ${v.to}`).join(", ")}` : `Hold all ${plural(jobs.length, "job")}`,
      attention: up.length ? "warn" : "info",
      facts: jobs.map((j, i) => {
        const v = verdicts[i];
        const record = j.runs ? `${plural(j.runs, "run")} (${j.ok} ok, ${j.held} held, ${j.failed} failed), ${plural(j.items, "item")}, ${j.scored ? `${j.material} of ${j.scored} scored outcomes corrected` : "nothing scored yet"}, ${plural(j.touches, "decision")} by people` : "no runs logged in 14 days";
        return `${j.job} ${j.name} at ${j.level}: ${record}. ${v.recommend === "promote" ? `Promote to ${v.to}.` : `Hold: ${v.why.join("; ")}.`}`;
      }),
      factsShown: 6,
      decider: "the owner",
      actions: up.length ? [{ key: "approve", label: `Promote ${up.length === 1 ? up[0].job : `${up.length} jobs`}` }, { key: "handled", label: "Hold" }] : [{ key: "handled", label: "Seen" }],
      payload: { agent, ymd, verdicts },
    };
  });
}

/** How a promotion the Agents Leader made itself is written in the levels' record. */
export const BY_LEADER = "Promoted by the Agents Leader";

/** The Agents Leader's own jobs: a judge doesn't grade itself, so these still go to the owners. */
export const SELF = "agents-leader";

export type Promotion = Verdict & { agent: string; to: string; from: string; record: string };

/**
 * The promotions the Agents Leader makes itself (owner, 29 Nov 2026): every written condition of the next level holds
 * (verdictFor: below the ceiling, an independent checker, nothing structural missing, outcomes scored, the window met).
 * Never its own jobs, never money (MONEY_AGENTS): those stay the owners' call.
 */
export function autoPromotions(board: Scoreboard, levels: JobLevels = {}, now = new Date()): Promotion[] {
  // a level a person set (an Undo, an owner's own change) stands for 14 days before the Agents Leader moves it again
  const personSet = (key: string) => {
    const l = levels[key];
    return !!l && !l.why.startsWith(BY_LEADER) && now.getTime() - Date.parse(l.since) < 14 * 86_400_000;
  };
  return board.jobs
    .filter((j) => j.agent !== SELF && !MONEY_AGENTS.has(j.agent) && !personSet(j.key))
    .map((j) => ({ j, v: verdictFor(j) }))
    .filter(({ v }) => v.recommend === "promote" && !!v.to)
    .map(({ j, v }) => ({ ...v, agent: j.agent, to: v.to!, from: j.level, record: `${plural(j.cleanRuns, "clean run")} in a row, ${j.scored ? `${j.material} of ${j.scored} scored outcomes corrected` : "nothing scored"}, ${plural(j.items, "item")} in 14 days` }));
}

export const PROMOTED_KEY = (agent: string, job: string, to: string, ymd: string) => `alpromo:${agent}/${job}:${to}:${ymd}`;

/** The owners told of a promotion the Agents Leader made, with its record and Undo. */
export function promotionNotice(p: Promotion, names: Record<string, string>, ymd: string): Proposal {
  return {
    key: PROMOTED_KEY(p.agent, p.job, p.to, ymd), agent: SELF, job: "AL4", outletId: null, level: "L2",
    title: names[p.agent] ?? p.agent, label: "Promoted",
    summary: `${p.job} ${p.name}: ${p.from} to ${p.to}`,
    attention: "info",
    facts: [
      `${BY_LEADER}: every condition for ${p.to} holds`,
      p.record,
      p.to === "L3" ? "At L3 it works on its own and you see it in the daily digest; a material mistake drops it a level at once" : "At L2 it works on its own when its checker passes; what its checker flags comes to you; a material mistake drops it a level at once",
    ],
    decider: "the owner",
    actions: [{ key: "handled", label: "Keep", primary: true }, { key: "undo", label: `Back to ${p.from}` }],
    payload: { agent: p.agent, job: p.job, from: p.from, to: p.to },
  };
}
