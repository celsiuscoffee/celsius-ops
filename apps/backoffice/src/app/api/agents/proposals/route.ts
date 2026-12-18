import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { proposalsByKey, agentsLeader, recordDecision } from "@celsius/agents";

export const dynamic = "force-dynamic";

type Row = { key: string; agent: string; job: string; outlet_id: string | null; level: string; status: string; body: unknown; issues: string[] | null; created_at: Date };

// GET /api/agents/proposals — what the agents have open (open or held), newest
// first, for the agents page. POST { key, action } — a person's press on one:
// the Agents Leader's cards do their work first (keep a lesson, undo a
// promotion, apply a review); every press is recorded with who made it.
// Owners and admins only, like the rest of /agents.
async function ownerOrAdmin() {
  const user = await getSession();
  if (!user) return { user: null, res: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  if (user.role !== "OWNER" && user.role !== "ADMIN") return { user: null, res: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  return { user, res: null };
}

export async function GET() {
  const { res } = await ownerOrAdmin();
  if (res) return res;
  try {
    const rows = await prisma.$queryRaw<Row[]>`
      select key, agent, job, outlet_id, level, status, body, issues, created_at
      from agent_proposal where status in ('open', 'held') order by created_at desc limit 100`;
    return NextResponse.json({
      proposals: rows.map((r) => ({ ...(r.body as object), key: r.key, agent: r.agent, job: r.job, outletId: r.outlet_id, level: r.level, status: r.status, issues: r.issues ?? [], since: r.created_at.toISOString() })),
    });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const { user, res } = await ownerOrAdmin();
  if (res || !user) return res!;
  const { key, action } = (await req.json().catch(() => ({}))) as { key?: string; action?: string };
  if (!key || !action) return NextResponse.json({ error: "key and action required" }, { status: 400 });
  const stored = await proposalsByKey(prisma, [key]);
  if (!stored) return NextResponse.json({ error: "Agent proposals could not be read" }, { status: 503 });
  const p = stored.get(key);
  if (!p) return NextResponse.json({ error: "No such proposal" }, { status: 404 });
  if (p.status !== "open" && p.status !== "held") return NextResponse.json({ error: `Already ${p.status}` }, { status: 409 });
  const by = user.name ?? user.id;
  const out = p.agent === "agents-leader"
    ? await agentsLeader.decideLeaderCard(prisma, p, action, by)
    : p.actions.some((a) => a.key === action)
      ? { done: null, ...(await recordDecision(prisma, { key, action, by })) }
      : { done: null, recorded: false, error: `No ${action} on this card` };
  if (out.error) return NextResponse.json(out, { status: 400 });
  return NextResponse.json(out);
}
