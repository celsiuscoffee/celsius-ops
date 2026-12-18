// The Agents Leader's jobs on the runtime: AL2 the scoreboard (with AL3,
// demotion, applied at once), AL4 the fortnightly review.
import type { PrismaClient } from "@prisma/client";
import type { AgentLevel, Proposal } from "../core/proposal";
import type { JobDef } from "../core/run";
import { mytDay, mytHour } from "../core/time";
import { readLevels, setLevel } from "./levels";
import { agentNames, bornLevels } from "../roles";
import { LESSON_WINDOW_DAYS, classifyCorrections, lessonProposal, loadCorrections, verifyLesson } from "./lessons";
import { loadRecord } from "./load";
import { BY_LEADER, autoPromotions, promotionNotice, reviewProposals } from "./review";
import { checkBoard, demotions, scoreboard, scoreboardLine, type Scoreboard } from "./scoreboard";

export type LeaderCtx = { db: PrismaClient; born?: Record<string, AgentLevel>; names?: Record<string, string> };

const WINDOW_DAYS = 14;
export const SCOREBOARD_KEY = (ymd: string) => `scoreboard:${ymd}`;

/** The scoreboard now, over the last 14 days. */
export async function currentScoreboard(ctx: LeaderCtx, now = new Date()): Promise<Scoreboard> {
  const since = new Date(now.getTime() - WINDOW_DAYS * 86_400_000);
  const [record, levels] = await Promise.all([loadRecord(ctx.db, since), readLevels(ctx.db)]);
  return { ...scoreboard(record.runs, record.decisions, levels, ctx.born ?? bornLevels(), since.toISOString()), };
}

/** AL2 at 5:00 AM, before the 6:00 AM brief that quotes it; AL3's demotions applied in the same run. */
export const AL2_JOB: JobDef<LeaderCtx> = {
  agent: "agents-leader", id: "AL2",
  due: (now) => mytHour(now) === 5,
  // its checker: the board it hands the owners adds up (checkBoard)
  verify: (p) => (p.key.startsWith("scoreboard:") ? checkBoard(p.payload as Scoreboard) : []),
  run: async (ctx, now) => {
    const since = new Date(now.getTime() - WINDOW_DAYS * 86_400_000);
    const [record, levels] = await Promise.all([loadRecord(ctx.db, since), readLevels(ctx.db)]);
    const board = scoreboard(record.runs, record.decisions, levels, ctx.born ?? bornLevels(), since.toISOString());
    // a board that doesn't add up demotes nobody: it is held for the owners instead (checkBoard)
    const broken = checkBoard(board);
    const down = broken.length ? [] : demotions(board, record.runs, record.decisions);
    for (const d of down) await setLevel(ctx.db, d.key, d.to, `Demoted from ${d.from}: ${d.why}`, now);
    const ymd = mytDay(now);
    const proposal: Proposal = {
      key: SCOREBOARD_KEY(ymd), agent: "agents-leader", job: "AL2", outletId: null, level: "L1",
      title: "Scoreboard", label: "Scoreboard", summary: scoreboardLine(board), attention: down.length ? "warn" : "info",
      facts: [
        ...down.map((d) => `Demoted ${d.key} from ${d.from} to ${d.to}: ${d.why}`),
        ...board.jobs.map((j) => `${j.key} at ${j.level}: ${j.runs} runs, ${j.items} items, ${j.scored ? `${j.material} of ${j.scored} corrected` : "nothing scored yet"}`),
      ],
      decider: "the owner", actions: [], payload: board, expiresAt: `${ymd}T23:59:59+08:00`,
    };
    return {
      proposals: [proposal], items: board.jobs.length,
      exceptions: down.length + (broken.length ? 1 : 0), issues: [...down.map((d) => `Demoted ${d.key} to ${d.to}: ${d.why}`), ...broken.map((b) => `Scoreboard held: ${b}`)],
      ...(broken.length ? { status: "held" as const } : {}),
      note: scoreboardLine(board),
    };
  },
};

/** Every other Monday (even ISO weeks), in the hour after midnight, Malaysian time. */
export function reviewDue(now: Date): boolean {
  const myt = new Date(now.getTime() + 8 * 3_600_000);
  if (myt.getUTCDay() !== 1 || myt.getUTCHours() !== 0) return false;
  const jan4 = new Date(Date.UTC(myt.getUTCFullYear(), 0, 4));
  const week = Math.ceil(((myt.getTime() - jan4.getTime()) / 86_400_000 + ((jan4.getUTCDay() + 6) % 7) + 1) / 7);
  return week % 2 === 0;
}

/**
 * AL4: each morning at 6:00 AM, the promotions the Agents Leader makes itself once a job's written conditions hold (owner,
 * 29 Nov 2026), each on a card to the owners with Undo; one review card per born agent every other Monday; and the asks
 * (Gosamē also asks here about the Buyer grouping orders and Roster at L2; those come with those roles.)
 */
export const AL4_JOB: JobDef<LeaderCtx> = {
  agent: "agents-leader", id: "AL4",
  due: (now) => reviewDue(now) || mytHour(now) === 6,
  run: async (ctx, now) => {
    const names = ctx.names ?? agentNames();
    // the promotions it makes itself, then the fortnight's review read from the levels as they now stand
    const promos = autoPromotions(await currentScoreboard(ctx, now), await readLevels(ctx.db), now);
    for (const p of promos) await setLevel(ctx.db, `${p.agent}/${p.job}`, p.to as AgentLevel, `${BY_LEADER}: ${p.record}`, now);
    const notices = promos.map((p) => promotionNotice(p, names, mytDay(now)));
    const review = reviewDue(now) ? reviewProposals(await currentScoreboard(ctx, now), names, mytDay(now)) : [];
    const proposals = [...notices, ...review];
    return {
      proposals, items: proposals.length,
      note: [promos.length ? `Promoted ${promos.map((p) => `${p.agent} ${p.job} to ${p.to}`).join(", ")}` : "", review.length ? `${review.length} agents reviewed` : ""].filter(Boolean).join("; ") || "Nothing to ask today",
    };
  },
};

/** The owners approved a review card: each job it recommends moves up one level. */
export async function applyReview(db: PrismaClient, payload: { verdicts?: { job: string; recommend: string; to: string | null }[]; agent?: string }, by: string, now = new Date()): Promise<string[]> {
  const done: string[] = [];
  for (const v of payload.verdicts ?? []) {
    if (v.recommend !== "promote" || !v.to || !payload.agent) continue;
    await setLevel(db, `${payload.agent}/${v.job}`, v.to as AgentLevel, `Promoted by the owners' review (${by})`, now);
    done.push(`${v.job} to ${v.to}`);
  }
  return done;
}

/** AL5, daily at 4:00 AM: the last 28 days' corrections, patterns proposed as lessons, the rest one-offs. */
export const AL5_JOB: JobDef<LeaderCtx> = {
  agent: "agents-leader", id: "AL5",
  verify: verifyLesson,
  due: (now) => mytHour(now) === 4,
  run: async (ctx, now) => {
    const rows = await loadCorrections(ctx.db, new Date(now.getTime() - LESSON_WINDOW_DAYS * 86_400_000));
    const { lessons, oneOffs } = classifyCorrections(rows);
    const names = ctx.names ?? agentNames();
    return {
      proposals: lessons.map((c) => lessonProposal(c, names)), items: rows.length,
      note: rows.length ? `${rows.length} ${rows.length === 1 ? "correction" : "corrections"}: ${lessons.length} ${lessons.length === 1 ? "pattern" : "patterns"} proposed as lessons, ${oneOffs} one-off` : "No corrections in 28 days",
    };
  },
};
