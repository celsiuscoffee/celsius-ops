// Folding away what nobody reads (owner, 30 Nov 2026: "execute all", after "what else to make the uiux 100x?"): in the
// 14 days to 30 Nov the agents put 378 items up and people decided 5; 194 expired with nobody looking, and some jobs
// were never opened at all (Roster checks 33 of 34, the scoreboard 14 of 14). A job whose items nobody has decided in
// 14 days, and nine in ten of which ran out unread, is folded: its cards leave the Inbox, one card from the Agents
// Leader says which and why, and "Show them again" puts them back (AppConfig agents:loud). A danger card always shows.
// Money never folds, and the Agents Leader's own promotions never do (each carries its Undo).
import type { PrismaClient } from "@prisma/client";
import { MONEY_AGENTS } from "./jobs";

export const FOLD = { days: 14, minItems: 8, unreadShare: 0.9 } as const;
export const LOUD_KEY = "agents:loud";
const NEVER_FOLD = new Set(["agents-leader/AL4"]);

export type JobNoise = { key: string; agent: string; job: string; label: string; items: number; unread: number; byPerson: number };

/** The jobs to fold: put up enough to judge, nobody decided one, and almost all ran out unread. */
export function foldedJobs(noise: JobNoise[], loud: Set<string>): JobNoise[] {
  return noise.filter((n) => !NEVER_FOLD.has(n.key) && !MONEY_AGENTS.has(n.agent) && !loud.has(n.key)
    && n.items >= FOLD.minItems && n.byPerson === 0 && n.unread / n.items >= FOLD.unreadShare);
}

/** The card that says what was folded and why, in a line per job. */
export function foldWords(folded: JobNoise[]): { title: string; lines: string[] } {
  const n = folded.length;
  return {
    title: `${n} ${n === 1 ? "kind of card" : "kinds of card"} folded away`,
    lines: [
      ...folded.map((f) => `${f.label}: ${f.unread} of ${f.items} ran out unread in ${FOLD.days} days`),
      "A warning that is urgent still comes here. Show them again to have every card back.",
    ],
  };
}

export function parseLoud(v: unknown): Set<string> {
  const jobs = (v && typeof v === "object" ? (v as { jobs?: unknown }).jobs : null);
  return new Set(Array.isArray(jobs) ? jobs.filter((x): x is string => typeof x === "string") : []);
}

/** Each job's items in the last 14 days: how many, how many ran out undecided, how many a person decided. */
export async function loadNoise(db: Pick<PrismaClient, "$queryRaw">, now = new Date()): Promise<{ noise: JobNoise[]; loud: Set<string> }> {
  const since = new Date(now.getTime() - FOLD.days * 86_400_000);
  const [rows, loud] = await Promise.all([
    db.$queryRaw<{ agent: string; job: string; label: string | null; items: number; unread: number; by_person: number }[]>`
      select p.agent, p.job, max(p.body->>'label') label, count(*)::int items,
        -- ran out unread: still waiting past its deadline, or closed as declined when it ran out (store.ts expireProposals)
        count(*) filter (where p.status = 'expired' or (p.status in ('open', 'held') and p.expires_at is not null and p.expires_at < ${now}))::int unread,
        count(*) filter (where exists (select 1 from agent_decision d where d.proposal_id = p.id and d.decided_by is not null))::int by_person
      from agent_proposal p where p.created_at >= ${since} group by p.agent, p.job`,
    db.$queryRaw<{ value: unknown }[]>`select value from "AppConfig" where key = ${LOUD_KEY}`.catch(() => []),
  ]);
  return {
    noise: rows.map((r) => ({ key: `${r.agent}/${r.job}`, agent: r.agent, job: r.job, label: r.label ?? `${r.agent} ${r.job}`, items: r.items, unread: r.unread, byPerson: r.by_person })),
    loud: parseLoud(loud[0]?.value),
  };
}
