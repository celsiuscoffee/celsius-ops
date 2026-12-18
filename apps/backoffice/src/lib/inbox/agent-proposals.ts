// Agent proposals in the Inbox (plan phase 1, 18 Dec 2026): what a role's job
// proposed (agent_proposal, @celsius/agents core/store.ts) becomes an Inbox
// card beside the existing approval queues. Read-only like every other source:
// "Open" goes to the agents page until each role's own page decides it.
// Deep imports keep this module free of the agents' server-only substrate.
import type { Proposal, Attention } from "@celsius/agents/src/core/proposal";
import { roleByKey } from "@celsius/agents/src/roles";
import type { InboxItem, InboxWhen } from "./types";

export type StoredProposal = Proposal & { status: string };

const WHEN: Record<Attention, InboxWhen> = { danger: "now", warn: "today", info: "week" };

/** One stored proposal as an Inbox card. Pure. */
export function proposalToInboxItem(p: StoredProposal, outletName: (id: string | null | undefined) => string): InboxItem {
  const role = roleByKey(p.agent)?.name ?? p.agent;
  const held = p.status === "held" || (p.issues?.length ?? 0) > 0;
  const where = p.outletId ? ` · ${outletName(p.outletId)}` : "";
  return {
    id: `agent:${p.key}`,
    source: "agent-proposals",
    area: "Agents",
    when: held ? "now" : WHEN[p.attention] ?? "week",
    title: `${p.label}: ${p.title}`.slice(0, 140),
    from: `${role}${where}${held ? " · held by its checks" : ""}`,
    why: [p.summary, ...p.facts.slice(0, p.factsShown ?? 4)].filter(Boolean),
    amountRM: p.amountRm,
    at: p.since ?? undefined,
    href: "/agents",
    hrefLabel: "Open agents",
  };
}

/** True when the error means the runtime tables are not there yet (migration not applied): the source shows nothing, not an outage. */
export const isMissingTable = (e: unknown) => /does not exist|42P01/.test(String((e as { message?: string })?.message ?? e));
