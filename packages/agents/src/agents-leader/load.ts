// Reads for the scoreboard (./scoreboard.ts): the run log and the decisions
// over the window, straight from agent_run and agent_decision.
import type { PrismaClient } from "@prisma/client";
import type { DecisionRow, RunRow } from "./scoreboard";

export async function loadRecord(db: Pick<PrismaClient, "$queryRaw">, since: Date): Promise<{ runs: RunRow[]; decisions: DecisionRow[] }> {
  const [runs, decisions] = await Promise.all([
    db.$queryRaw<{ agent: string; job: string; status: RunRow["status"]; items: number; at: Date }[]>`
      select agent, job, status, items, started_at as at from agent_run where started_at >= ${since}`,
    db.$queryRaw<{ agent: string; job: string; action: string; material: boolean; by_person: boolean; at: Date }[]>`
      select p.agent, p.job, d.action, d.material, (d.decided_by is not null) as by_person, d.decided_at as at
      from agent_decision d join agent_proposal p on p.id = d.proposal_id where d.decided_at >= ${since}`,
  ]);
  return {
    runs: runs.map((r) => ({ agent: r.agent, job: r.job, status: r.status, items: Number(r.items), at: new Date(r.at).toISOString() })),
    decisions: decisions.map((d) => ({ agent: d.agent, job: d.job, action: d.action, material: d.material, byPerson: d.by_person, at: new Date(d.at).toISOString() })),
  };
}
