import { describe, expect, it } from "vitest";
import { LESSON_KEY, classifyCorrections, lessonProposal, type CorrectionRow } from "./lessons";
import type { JobSpec } from "./jobs";
import { afterAll, beforeAll } from "vitest";
import { JOBS } from "./jobs";

// Gosamē's job specs these tests were written against (makan-minum/gosame agents-leader/jobs.ts, 18 Dec 2026): the
// scoreboard, levels and review logic is the same at Celsius; the specs join Celsius's JOBS as each role is ported.
const GOSAME_FIXTURE: JobSpec[] = [
  { agent: "agents-leader", id: "AL1", name: "Morning Brief", ceiling: "L3", verifier: true, window: { kind: "runs", n: 14 }, missing: [] },
  { agent: "analyst", id: "A1", name: "Find and rank insights", ceiling: "L3", verifier: true, window: { kind: "runs", n: 28 }, missing: ["20 insights scored final, at least 70% sized right (28 Nov at the earliest), and the fire drill"], startsAt: "L2" },
  { agent: "kitchen-planner", id: "K1", name: "Central kitchen runs", ceiling: "L3", verifier: true, window: { kind: "runs", n: 20 }, missing: [], go: "approve", goWhen: "info" },
  { agent: "buyer", id: "B1", name: "Draft supplier orders", ceiling: "L3", verifier: true, window: { kind: "runs", n: 5 }, missing: ["stock counted, so drafts rest on known stock", "buying in Office again: suggestions only since 28 Nov 2026, until a new officer orders in the app (Ammar Shahrin; Ammar Roslizar, 29 Nov 2026: \"stick like ammar shahrin said\"); its caps are in place (verify.ts BUYER_CAPS, A2 auto-send)"], startsAt: "L1" },
  { agent: "stock-controller", id: "S2", name: "Count gap reasons", ceiling: "L3", verifier: true, window: { kind: "runs", n: 10 }, missing: [], toScore: ["counts closed by a person with a reason for each gap, so its suggestions can be scored (the counts it closes itself are not scored)"], go: "apply", goWhen: "info" },
  { agent: "stock-controller", id: "S3", name: "Weekly food cost", ceiling: "L3", verifier: true, window: { kind: "runs", n: 4 }, missing: [], toScore: ["a full count each week, so the cost is real"], go: "handled", goWhen: "info" },
  { agent: "stock-controller", id: "S4", name: "Waste review", ceiling: "L3", verifier: true, window: { kind: "runs", n: 4 }, missing: [], toScore: ["waste logged with a photo"], go: "handled", goWhen: "info" },
  { agent: "stock-controller", id: "S5", name: "FIFO", ceiling: "L3", verifier: true, window: { kind: "runs", n: 14 }, missing: [] },
  { agent: "talent", id: "T5", name: "Probation", ceiling: "L1", verifier: true, window: { kind: "runs", n: 4 }, missing: ["at its ceiling: a person decides every probation"] },
  { agent: "payables", id: "P1", name: "Bills run", ceiling: "L3", verifier: true, window: { kind: "runs", n: 20 }, missing: ["every payment through the run (none had been by 28 Nov 2026)", "deliveries recorded, so bills can be matched", "the fire drill", "the owners' payment limit: L1 until they set it (owner, 29 Nov 2026: \"perhaps L1 first\")"], startsAt: "L1" },
];
beforeAll(() => { JOBS.push(...GOSAME_FIXTURE); });
afterAll(() => { JOBS.splice(JOBS.length - GOSAME_FIXTURE.length, GOSAME_FIXTURE.length); });

const row = (id: string, changes: CorrectionRow["changes"], agent = "buyer", job = "B1"): CorrectionRow => ({ decisionId: id, agent, job, at: "2026-10-20T00:00:00Z", changes });

describe("AL5 corrections into lessons", () => {
  it("the same thing changed twice or more is a pattern; once is a one-off", () => {
    const { lessons, oneOffs } = classifyCorrections([
      row("d1", [{ what: "Mackerel", proposed: 10, done: 14 }, { what: "Rice", proposed: 5, done: 3 }]),
      row("d2", [{ what: "Mackerel", proposed: 8, done: 11 }]),
      row("d3", [{ what: "mackerel", proposed: 9, done: 13 }]),
    ]);
    expect(oneOffs).toBe(1);
    expect(lessons).toHaveLength(1);
    expect(lessons[0]).toMatchObject({ agent: "buyer", job: "B1", what: "Mackerel", times: 3, sources: ["d1", "d2", "d3"] });
    expect(lessons[0].text).toBe("Mackerel: people set more than the draft supplier orders proposed 3 times, by about 4 (median)");
  });

  it("a number moved both up and down has no direction to learn: a one-off, never a lesson (30 Nov 2026)", () => {
    const { lessons, oneOffs } = classifyCorrections([
      row("d1", [{ what: "Onion", proposed: 10, done: 14 }]),
      row("d2", [{ what: "Onion", proposed: 10, done: 6 }]),
    ]);
    expect(lessons).toEqual([]);
    expect(oneOffs).toBe(1);
  });

  it("a reason people keep changing names what they chose instead", () => {
    const { lessons } = classifyCorrections([
      row("a", [{ what: "Squid", proposed: "Waste not logged", done: "Past use-by" }], "stock-controller", "S2"),
      row("b", [{ what: "Squid", proposed: "Waste not logged", done: "Past use-by" }], "stock-controller", "S2"),
    ]);
    expect(lessons[0].text).toBe('Squid: people changed the count gap reasons 2 times; 2 of them to "Past use-by"');
  });

  it("is a proposal for the owners, kept or one-off", () => {
    const [c] = classifyCorrections([row("d1", [{ what: "Mackerel", proposed: 10, done: 14 }]), row("d2", [{ what: "Mackerel", proposed: 8, done: 11 }])]).lessons;
    const p = lessonProposal(c, { buyer: "Buyer" });
    expect(p.key).toBe(LESSON_KEY("buyer", "B1", "Mackerel"));
    expect(p.key).toBe("allesson:buyer/B1/mackerel");
    expect(p.decider).toBe("the owner");
    expect(p.actions.map((a) => a.key)).toEqual(["approve", "handled"]);
  });
});
