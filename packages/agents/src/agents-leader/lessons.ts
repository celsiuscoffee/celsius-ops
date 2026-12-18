// The Agents Leader's AL5 (birth kit § 2): corrections into lessons. Every
// material correction a person made to an agent's proposal (agent_decision,
// material) in the last 28 days is grouped by job and by what was changed.
// The same thing changed twice or more is a pattern: proposed as a lesson,
// citing every correction it rests on. Changed once is a one-off. The
// owners keep or drop each lesson (charter § 3: lessons are reviewed); a kept
// one is stored (AppConfig "agents:lessons") and the runtime shows it on that
// job's proposals (core/run.ts keptLessons). Changing how an agent works out
// its numbers from a lesson is a code change, made with the owners.
import { kitJob } from "./kit-jobs";
import type { PrismaClient } from "@prisma/client";
import type { Change, Proposal } from "../core/proposal";
import { specOf } from "./jobs";

export const LESSON_WINDOW_DAYS = 28;
/** a change seen this often in the window is a pattern, not a one-off */
export const LESSON_MIN = 2;
export const LESSONS_KEY = "agents:lessons";
export const LESSON_KEY = (agent: string, job: string, what: string) => `allesson:${agent}/${job}/${slug(what)}`;

export type CorrectionRow = { decisionId: string; agent: string; job: string; at: string; changes: Change[] };
export type LessonCandidate = { agent: string; job: string; what: string; times: number; text: string; sources: string[] };
export type Lesson = LessonCandidate & { keptBy: string; at: string };

function slug(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "item";
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : 0;
};
const n = (x: number) => Number(x.toFixed(2)).toLocaleString("en-MY");

/**
 * What the changes to one thing say, in one sentence; null when they say nothing to learn: numbers moved both up and
 * down have no one direction, so they are one-offs (30 Nov 2026: 12 of 40 waiting lessons were "both up and down").
 */
function pattern(what: string, changes: Change[], jobName: string): string | null {
  const nums = changes.filter((c) => typeof c.proposed === "number" && typeof c.done === "number") as { proposed: number; done: number }[];
  if (nums.length === changes.length && nums.length) {
    const deltas = nums.map((c) => c.done - c.proposed);
    const up = deltas.filter((d) => d > 0).length, down = deltas.filter((d) => d < 0).length;
    const way = up && !down ? "more" : down && !up ? "less" : null;
    const by = median(deltas.map(Math.abs));
    return way ? `${what}: people set ${way} than the ${jobName.toLowerCase()} proposed ${changes.length} times, by about ${n(by)} (median)` : null;
  }
  // words (a reason, a stage): what people chose instead, most often first
  const chosen = new Map<string, number>();
  for (const c of changes) chosen.set(String(c.done), (chosen.get(String(c.done)) ?? 0) + 1);
  const [top, k] = [...chosen.entries()].sort((a, b) => b[1] - a[1])[0];
  return `${what}: people changed the ${jobName.toLowerCase()} ${changes.length} times; ${k} of them to "${top}"`;
}

/** Group the window's corrections: patterns become lesson candidates, the rest are one-offs. */
export function classifyCorrections(rows: CorrectionRow[]): { lessons: LessonCandidate[]; oneOffs: number } {
  const by = new Map<string, { agent: string; job: string; what: string; changes: Change[]; sources: Set<string> }>();
  for (const r of rows) {
    for (const c of r.changes) {
      const k = `${r.agent}/${r.job}/${c.what.toLowerCase()}`;
      const g = by.get(k) ?? { agent: r.agent, job: r.job, what: c.what, changes: [], sources: new Set<string>() };
      g.changes.push(c);
      g.sources.add(r.decisionId);
      by.set(k, g);
    }
  }
  const lessons: LessonCandidate[] = [];
  let oneOffs = 0;
  for (const g of by.values()) {
    const text = g.sources.size < LESSON_MIN ? null : pattern(g.what, g.changes, specOf(g.agent, g.job)?.name ?? g.job);
    if (!text) { oneOffs++; continue; }
    lessons.push({ agent: g.agent, job: g.job, what: g.what, times: g.sources.size, text, sources: [...g.sources] });
  }
  lessons.sort((a, b) => b.times - a.times || a.what.localeCompare(b.what));
  return { lessons, oneOffs };
}

/** One lesson candidate as a proposal for the owners: keep it, or call it a one-off. */
/**
 * AL5's checker (charter § 3, owners 29 Nov 2026): a lesson names a job its agent has, is a pattern (two corrections or
 * more, each its own record) or a person's own ask in a 1:1, and is one plain sentence. Pure.
 */
export function verifyLesson(p: Proposal): string[] {
  const c = p.payload as LessonCandidate | undefined;
  if (!c) return ["no lesson on it"];
  const out: string[] = [];
  const asked = c.what.startsWith("1on1 ");
  if (!kitJob(c.agent, c.job) && !specOf(c.agent, c.job)) out.push(`${c.job} is not one of ${c.agent}'s jobs`);
  if (!asked && c.times < 2) out.push("one correction is a one-off, not a pattern");
  if (new Set(c.sources).size !== c.sources.length) out.push("the same correction counted twice");
  if (!asked && c.sources.length < c.times) out.push(`${c.times} corrections claimed, ${c.sources.length} on record`);
  const words = c.text.trim();
  if (words.length < 10 || words.length > 300) out.push("not one plain sentence");
  if (/both up and down/.test(words)) out.push("changed both up and down: no one direction to learn");
  return out;
}

export function lessonProposal(c: LessonCandidate, names: Record<string, string>): Proposal {
  return {
    key: LESSON_KEY(c.agent, c.job, c.what), agent: "agents-leader", job: "AL5", outletId: null, level: "L1",
    title: names[c.agent] ?? c.agent, label: "Lesson to keep", summary: c.text,
    attention: "info",
    facts: [
      c.text,
      `From ${c.times} corrections in the last ${LESSON_WINDOW_DAYS} days, each recorded with what was proposed and what was done`,
      `Kept, it is added to each ${c.job} proposal from ${names[c.agent] ?? c.agent}'s scheduled runs, for the person deciding. Dropped, these count as one-offs`,
    ],
    decider: "the owner",
    actions: [{ key: "approve", label: "Keep as a lesson", primary: true }, { key: "handled", label: "One-off" }],
    payload: c,
  };
}

/** Every material correction decided since `since`, with what changed. */
export async function loadCorrections(db: Pick<PrismaClient, "$queryRaw">, since: Date): Promise<CorrectionRow[]> {
  const rows = await db.$queryRaw<{ id: string; agent: string; job: string; at: Date; correction: { changes?: Change[] } | null }[]>`
    select d.id::text as id, p.agent, p.job, d.decided_at as at, d.correction
    from agent_decision d join agent_proposal p on p.id = d.proposal_id
    where d.material and d.decided_at >= ${since}`;
  return rows.map((r) => ({ decisionId: r.id, agent: r.agent, job: r.job, at: new Date(r.at).toISOString(), changes: r.correction?.changes ?? [] }));
}

export async function readLessons(db: Pick<PrismaClient, "appConfig">): Promise<Record<string, Lesson>> {
  const row = await db.appConfig.findUnique({ where: { key: LESSONS_KEY } }).catch(() => null);
  return (row?.value ?? {}) as Record<string, Lesson>;
}

/** Keep a lesson the owners approved. */
export async function keepLesson(db: Pick<PrismaClient, "appConfig">, c: LessonCandidate, by: string, at = new Date()): Promise<void> {
  const all = await readLessons(db);
  all[LESSON_KEY(c.agent, c.job, c.what)] = { ...c, keptBy: by, at: at.toISOString() };
  await db.appConfig.upsert({ where: { key: LESSONS_KEY }, create: { key: LESSONS_KEY, value: all }, update: { value: all } });
}

/** The kept lessons for one agent's job, newest first: what the agent reads before it works. */
export async function lessonsFor(db: Pick<PrismaClient, "appConfig">, agent: string, job: string): Promise<Lesson[]> {
  return Object.values(await readLessons(db)).filter((l) => l.agent === agent && l.job === job).sort((a, b) => b.at.localeCompare(a.at));
}
