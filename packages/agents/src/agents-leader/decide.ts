// What a person's press on one of the Agents Leader's cards does, before the
// decision is recorded (core/store.ts recordDecision): keep a lesson (AL5),
// undo a promotion it made (AL4), or apply the promotions a review recommends
// (AL4). Every other press is recorded as it is. One function, so every
// surface (the agents page, later the Inbox) does the same thing.
import type { PrismaClient } from "@prisma/client";
import type { AgentLevel, Proposal } from "../core/proposal";
import { recordDecision } from "../core/store";
import { keepLesson, type LessonCandidate } from "./lessons";
import { setLevel } from "./levels";
import { applyReview } from "./jobs-al";

export type LeaderPress = { done: string | null; recorded: boolean; error: string | null };

export async function decideLeaderCard(db: PrismaClient, p: Proposal, action: string, by: string, now = new Date()): Promise<LeaderPress> {
  if (!p.actions.some((a) => a.key === action)) return { done: null, recorded: false, error: `No ${action} on this card` };
  let done: string | null = null;
  if (p.job === "AL5" && action === "approve") {
    await keepLesson(db, p.payload as LessonCandidate, by, now);
    done = "Lesson kept";
  } else if (p.job === "AL4" && p.key.startsWith("alpromo:") && action === "undo") {
    const pay = p.payload as { agent: string; job: string; from: AgentLevel };
    await setLevel(db, `${pay.agent}/${pay.job}`, pay.from, `Undone by ${by}: back to ${pay.from}`, now);
    done = `${pay.job} back to ${pay.from}`;
  } else if (p.job === "AL4" && action === "approve") {
    const moved = await applyReview(db, p.payload as Parameters<typeof applyReview>[1], by, now);
    done = moved.length ? `Promoted ${moved.join(", ")}` : "Nothing to promote";
  }
  const r = await recordDecision(db, { key: p.key, action, by, note: done });
  return { done, ...r };
}
