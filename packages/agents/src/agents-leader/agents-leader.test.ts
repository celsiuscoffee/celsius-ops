import { describe, expect, it } from "vitest";
import { demotions, levelOf, scoreboard, scoreboardLine, type DecisionRow, type JobScore, type RunRow } from "./scoreboard";
import { autoPromotions, nextSteps, promotionNotice, reviewProposals, verdictFor } from "./review";
import { reviewDue } from "./jobs-al";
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

const run = (job: string, at: string, status: RunRow["status"] = "ok", items = 10, agent = "kitchen-planner"): RunRow => ({ agent, job, status, items, at });
const done = (job: string, at: string, material: boolean, agent = "kitchen-planner"): DecisionRow => ({ agent, job, action: "done", material, byPerson: false, at });
const born = { "kitchen-planner": "L1" as const };
const SPEC: JobSpec[] = [{ agent: "kitchen-planner", id: "K1", name: "Central kitchen runs", ceiling: "L3", verifier: true, window: { kind: "runs", n: 3 }, missing: [] }];

describe("scoreboard", () => {
  it("counts only born agents and the share done at L2 or L3", () => {
    const b = scoreboard([run("K1", "2026-10-20"), run("F1", "2026-10-20", "ok", 5, "forecaster")], [], { "kitchen-planner/K1": { level: "L2", since: "2026-10-01", why: "" } }, born, "2026-10-13", SPEC);
    expect(b.jobs.map((j) => j.key)).toEqual(["kitchen-planner/K1"]);
    expect(b.autonomyPct).toBe(100);
    expect(scoreboardLine(b)).toContain("100% of 10 items");
  });

  it("counts clean runs from the last material correction or failure", () => {
    const runs = [run("K1", "2026-10-20"), run("K1", "2026-10-21", "failed"), run("K1", "2026-10-22"), run("K1", "2026-10-23"), run("K1", "2026-10-24")];
    const b = scoreboard(runs, [done("K1", "2026-10-22T12:00", true)], {}, born, "2026-10-13", SPEC);
    expect(b.jobs[0].cleanRuns).toBe(2);
    expect(b.jobs[0].material).toBe(1);
  });

  it("starts a job at L2 when its checker is in place (owner, 29 Nov 2026), else at its kit's start or its agent's birth level", () => {
    // A1 has its checker and starts at L2; K1 too, with nothing missing; B1 waits on its order limits; money stays at L1
    expect(levelOf({}, { analyst: "L1" }, "analyst", "A1").level).toBe("L2");
    expect(levelOf({}, born, "kitchen-planner", "K1").level).toBe("L2");
    expect(levelOf({}, { buyer: "L1" }, "buyer", "B1").level).toBe("L1");
    expect(levelOf({}, { payables: "L1" }, "payables", "P1").level).toBe("L1");
    expect(levelOf({}, { talent: "L1" }, "talent", "T5").level).toBe("L1");
    expect(levelOf({}, { analyst: "L1" }, "analyst", "A3").level).toBe("L2");
    expect(levelOf({}, { analyst: "L1" }, "analyst", "A9").level).toBe("L1");
    expect(levelOf({}, {}, "analyst", "A3").level).toBe("L0");
    expect(levelOf({ "analyst/A3": { level: "L1", since: "2026-11-01", why: "demoted" } }, { analyst: "L1" }, "analyst", "A3").level).toBe("L1");
  });

  it("says when nothing is logged", () => {
    expect(scoreboardLine(scoreboard([], [], {}, born, "2026-10-13", SPEC))).toMatch(/no work logged/);
  });
});

describe("demotions", () => {
  it("drops a job above L1 one level after a material correction since its level was set", () => {
    const levels = { "kitchen-planner/K1": { level: "L3" as const, since: "2026-10-20", why: "" } };
    const decisions = [done("K1", "2026-10-19", true), done("K1", "2026-10-22", true)];
    const b = scoreboard([run("K1", "2026-10-22")], decisions, levels, born, "2026-10-13", SPEC);
    expect(demotions(b, [run("K1", "2026-10-22")], decisions)).toEqual([{ key: "kitchen-planner/K1", from: "L3", to: "L2", why: "1 material correction since it reached L3" }]);
  });

  it("never demotes an L1 job", () => {
    // K4 has no checker yet, so it starts at L1
    const b = scoreboard([run("K4", "2026-10-22", "failed")], [], {}, born, "2026-10-13");
    expect(b.jobs.find((j) => j.job === "K4")?.level).toBe("L1");
    expect(demotions(b, [run("K4", "2026-10-22", "failed")], []).filter((d) => d.key === "kitchen-planner/K4")).toEqual([]);
  });
});

describe("review", () => {
  const clean = [run("K1", "2026-10-20"), run("K1", "2026-10-21"), run("K1", "2026-10-22")];

  it("holds with reasons until outcomes are scored and the window is met", () => {
    const j = scoreboard(clean.slice(0, 2), [], {}, born, "2026-10-13", SPEC).jobs[0];
    const v = verdictFor(j);
    expect(v.recommend).toBe("hold");
    expect(v.why).toContain("no outcome scored yet against what was really done");
  });

  it("recommends the next level when every condition holds, and the owners decide", () => {
    // K1's real spec needs 20 clean runs; give it 20
    const runs = Array.from({ length: 20 }, (_, i) => run("K1", `2026-10-${String(i + 1).padStart(2, "0")}`));
    const b = scoreboard(runs, [done("K1", "2026-10-02", false)], {}, born, "2026-10-01");
    const k1 = b.jobs.find((j) => j.job === "K1")!;
    // it starts at L2 (its checker is in place), so its record takes it to L3
    expect(verdictFor(k1)).toMatchObject({ recommend: "promote", to: "L3" });
    const [p] = reviewProposals(b, { "kitchen-planner": "Kitchen planner" }, "2026-10-26");
    expect(p.key).toBe("alreview:kitchen-planner:2026-10-26");
    expect(p.decider).toBe("the owner");
    expect(p.actions.map((a) => a.key)).toEqual(["approve", "handled"]);
  });

  it("lists the same conditions as a checklist: met ones ticked, a promoted job with every line ticked", () => {
    const runs = Array.from({ length: 20 }, (_, i) => run("K1", `2026-10-${String(i + 1).padStart(2, "0")}`));
    const ready = scoreboard(runs, [done("K1", "2026-10-02", false)], {}, born, "2026-10-01").jobs.find((j) => j.job === "K1")!;
    const r = nextSteps(ready);
    expect(r.to).toBe("L3");
    expect(r.steps.length).toBeGreaterThan(0);
    expect(r.steps.every((s) => s.done)).toBe(verdictFor(ready).recommend === "promote");
    const early = scoreboard(clean.slice(0, 2), [], {}, born, "2026-10-13", SPEC).jobs[0];
    const e = nextSteps(early);
    expect(e.steps.find((s) => s.label === "Results scored against what really happened")?.done).toBe(false);
    expect(e.steps.some((s) => !s.done)).toBe(true);
    expect(nextSteps({ ...early, level: early.ceiling })).toEqual({ to: null, steps: [] });
  });
});

describe("what only grades a job holds it from L3, never from working on its own (owner, 29 Nov 2026)", () => {
  const s2 = (level: "L1" | "L2"): JobScore => ({ key: "stock-controller/S2", agent: "stock-controller", job: "S2", name: "Count gap reasons", level, ceiling: "L3", since: null, runs: 12, ok: 12, held: 0, failed: 0, items: 12, lastRun: null, scored: 0, material: 0, touches: 0, cleanRuns: 12 });
  it("S2 starts at L2 now that nothing it works with is missing", () => {
    for (const id of ["S2", "S3", "S4", "S5"]) expect(levelOf({}, { "stock-controller": "L1" }, "stock-controller", id).level).toBe("L2");
  });
  it("lists the record it is scored against only on the way to L3", () => {
    const toL3 = verdictFor(s2("L2")).why.join(" | ");
    expect(toL3).toMatch(/needs counts closed by a person/);
    const toL2 = verdictFor(s2("L1")).why.join(" | ");
    expect(toL2).not.toMatch(/needs counts closed by a person/);
    expect(nextSteps(s2("L1")).steps.some((st) => /^Counts closed by a person/.test(st.label))).toBe(false);
    expect(nextSteps(s2("L2")).steps.some((st) => /^Counts closed by a person/.test(st.label))).toBe(true);
  });
});

describe("the Agents Leader promotes on its own (owner, 29 Nov 2026)", () => {
  const twenty = Array.from({ length: 20 }, (_, i) => run("K1", `2026-10-${String(i + 1).padStart(2, "0")}`));
  it("promotes a job whose every written condition holds, and tells the owners with Undo", () => {
    const b = scoreboard(twenty, [done("K1", "2026-10-02", false)], {}, born, "2026-10-01");
    const [p] = autoPromotions(b);
    expect(p).toMatchObject({ agent: "kitchen-planner", job: "K1", from: "L2", to: "L3" });
    const n = promotionNotice(p, { "kitchen-planner": "Kitchen planner" }, "2026-11-30");
    expect(n.key).toBe("alpromo:kitchen-planner/K1:L3:2026-11-30");
    expect(n.actions.map((a) => a.key)).toEqual(["handled", "undo"]);
    expect(n.payload).toEqual({ agent: "kitchen-planner", job: "K1", from: "L2", to: "L3" });
  });
  it("leaves its own jobs and money to the owners, and a job short of its window where it is", () => {
    const own = twenty.map((r) => ({ ...r, agent: "agents-leader", job: "AL1" }));
    const b = scoreboard(own, [done("AL1", "2026-10-02", false, "agents-leader")], {}, { "agents-leader": "L1" }, "2026-10-01");
    expect(verdictFor(b.jobs.find((j) => j.job === "AL1")!).recommend).toBe("promote");
    expect(autoPromotions(b)).toEqual([]);
    expect(autoPromotions(scoreboard(twenty.slice(0, 3), [done("K1", "2026-10-02", false)], {}, born, "2026-10-01"))).toEqual([]);
  });
  it("leaves a level a person set alone for 14 days (an Undo), and moves it again after", () => {
    const set = { "kitchen-planner/K1": { level: "L2" as const, since: "2026-11-20T00:00:00Z", why: "Undone by Ammar: back to L2" } };
    const b = scoreboard(twenty, [done("K1", "2026-10-02", false)], set, born, "2026-10-01");
    expect(autoPromotions(b, set, new Date("2026-11-30T00:00:00Z"))).toEqual([]);
    expect(autoPromotions(b, set, new Date("2026-12-05T00:00:00Z")).map((p) => p.job)).toEqual(["K1"]);
  });
});

describe("reviewDue", () => {
  it("is due only in the first hour of a Monday in an even ISO week, Malaysian time", () => {
    // Mon 26 Oct 2026 is ISO week 44; 00:30 MYT = Sun 25 Oct 16:30 UTC
    expect(reviewDue(new Date("2026-10-25T16:30:00Z"))).toBe(true);
    expect(reviewDue(new Date("2026-10-25T17:30:00Z"))).toBe(false);
    // Mon 2 Nov 2026 is week 45
    expect(reviewDue(new Date("2026-11-01T16:30:00Z"))).toBe(false);
  });
});
