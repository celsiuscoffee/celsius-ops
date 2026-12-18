// What an agent hands every surface (the backoffice, Staff, WhatsApp): a
// proposal, never a screen object (Agents Leader review 26 Oct 2026 § 3).
// A surface decides how it looks; the agent decides what it says. A person's
// decision comes back as a Decision, with the diff between what was proposed
// and what was done: the correction the levels, demotion and lessons read.
// Pure types and helpers; the store is ./store.ts.

/** The charter's four levels (docs/agents/agents-charter.md § 3). */
export type AgentLevel = "L0" | "L1" | "L2" | "L3";

/** How soon a person should look: info = when convenient, warn = today, danger = now. */
export type Attention = "info" | "warn" | "danger";

/**
 * Something a person can do with it on any surface; links are the surface's
 * business. `primary`: the action it recommends. `ask`: the question a
 * surface asks before doing it ("Send Yow Seng this reminder on WhatsApp?").
 */
export type ProposalAction = {
  key: string; label: string; primary?: boolean; ask?: string;
  /** who it sends to outside Celsius (a supplier's name): a surface with Undo holds it a few seconds instead of asking */
  sends?: string;
};

export type Proposal = {
  /** one proposal per subject: "preplist:<outlet>:<day>" */
  key: string;
  agent: string;
  /** the job id from the agent's birth kit ("K3") */
  job: string;
  outletId: string | null;
  level: AgentLevel;
  /** what it is about: the place, the supplier */
  title: string;
  /** what kind of proposal, in a few words: "Prep list" */
  label: string;
  /** one line under the title */
  summary: string;
  attention: Attention;
  /** the case, one fact a line; every number comes from a record */
  facts: string[];
  /** how many facts a short view shows */
  factsShown?: number;
  /** who decides, in words: "the kitchen lead" */
  decider: string;
  actions: ProposalAction[];
  /** the figure to show beside it: "RM 120" */
  value?: string;
  amountRm?: number;
  /** the structured plan a correction is measured against */
  payload?: unknown;
  /** verifier checks that failed; a proposal with issues is held */
  issues?: string[];
  /** ISO time after which it no longer applies */
  expiresAt?: string | null;
  /** the record it is about, for a surface to link to ({ kind: "order", id }) */
  ref?: { kind: string; id: string };
  /** when it started waiting on a person (ISO), for "waiting 2 h" */
  since?: string | null;
  /**
   * What it claims is worth doing, for the scorekeeper (./scorekeeper.ts, the
   * Analyst's A3): the measure it rests on, its value and unit, and the
   * method's version. Scored 4 weeks on against the same measure.
   */
  claim?: { measure: string; value: number; unit: string; method: string };
  /**
   * What the agent says about it, in its own words: written by Claude as this agent, from these facts only, and
   * checked (every number and name in the facts) before it is kept (Gosamē's model, ported 18 Dec 2026). `of` is saidOf() of the words it was written from: when the job
   * rewrites the proposal, an old message no longer matches and the plain summary shows until it is written again.
   */
  said?: { text: string; of: string };
};

/** A short fingerprint of what a proposal says (title, label, summary, value, facts), for `said.of`. Pure. */
export function saidOf(p: Pick<Proposal, "title" | "label" | "summary" | "facts"> & { value?: string }): string {
  const s = [p.title, p.label, p.summary, p.value ?? "", ...p.facts].join("\u0001");
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36);
}

/** The agent's own words for a proposal, when they were written from what it says now. */
export const saidNow = (p: Proposal): string | null => (p.said && p.said.of === saidOf(p) ? p.said.text : null);

/** One change between what was proposed and what was done. */
export type Change = { what: string; proposed: number | string | null; done: number | string | null };

/** The diff a decision carries. `material` follows the job's written definition (birth kit § 2). */
export type Correction = { material: boolean; changes: Change[] };

export type Decision = {
  key: string;
  /** the button pressed ("approved", "handled"), or "done" when the agent read what was done */
  action: string;
  /** the user who decided; null when the agent read it from the records */
  by: string | null;
  done?: unknown;
  correction?: Correction | null;
  note?: string | null;
};

/** A proposal with what its verifier found: held when anything failed. */
export function withIssues(p: Proposal, issues: string[]): Proposal {
  if (!issues.length) return p;
  return {
    ...p,
    attention: p.attention === "danger" ? "danger" : "warn",
    issues: [...(p.issues ?? []), ...issues],
    facts: [...issues.map((i) => `Held: ${i}`), ...p.facts],
  };
}

export const isHeld = (p: Pick<Proposal, "issues">) => (p.issues?.length ?? 0) > 0;
