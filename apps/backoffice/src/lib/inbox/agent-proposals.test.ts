import { describe, expect, it } from "vitest";
import { isMissingTable, proposalToInboxItem, type StoredProposal } from "./agent-proposals";

const p = (o: Partial<StoredProposal> = {}): StoredProposal => ({
  key: "countgap:sa:2026-12-18", agent: "stock-controller", job: "SC1", outletId: "sa", level: "L1",
  title: "Shah Alam", label: "Count gaps", summary: "3 items off by RM 84", attention: "warn",
  facts: ["Milk: 4 L short", "Beans: 1 kg short"], decider: "the outlet manager", actions: [], status: "open", ...o,
});
const name = (id: string | null | undefined) => (id === "sa" ? "Shah Alam" : "?");

describe("agent proposals in the Inbox", () => {
  it("names the role and the outlet, and keeps the summary first", () => {
    const i = proposalToInboxItem(p(), name);
    expect(i).toMatchObject({ id: "agent:countgap:sa:2026-12-18", area: "Agents", when: "today", title: "Count gaps: Shah Alam", from: "Stock controller · Shah Alam" });
    expect(i.why).toEqual(["3 items off by RM 84", "Milk: 4 L short", "Beans: 1 kg short"]);
  });

  it("puts a proposal its checks held in Act now", () => {
    const i = proposalToInboxItem(p({ status: "held", issues: ["over RM 10,000"] }), name);
    expect(i.when).toBe("now");
    expect(i.from).toContain("held by its checks");
  });

  it("treats a missing table as nothing waiting, not an outage", () => {
    expect(isMissingTable(new Error('relation "agent_proposal" does not exist'))).toBe(true);
    expect(isMissingTable(new Error("timeout"))).toBe(false);
  });
});
