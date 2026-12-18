import { describe, expect, it } from "vitest";
import { withIssues, type Proposal } from "./proposal";
import { runJob, type JobDef } from "./run";
import { drillResult } from "./pause";
import { addDays, mytDay, mytHour } from "./time";

const p = (o: Partial<Proposal> = {}): Proposal => ({
  key: "x:1", agent: "kitchen-planner", job: "K3", outletId: "bt", level: "L1", title: "Bukit Tunku", label: "Prep list",
  summary: "", attention: "info", facts: ["a fact"], decider: "the kitchen lead", actions: [{ key: "handled", label: "Seen" }], ...o,
});

/** A database that records the SQL it was sent (tagged templates join their strings). */
function fakeDb(fail = false) {
  const sent: string[] = [];
  const tag = (ret: unknown) => (strings: TemplateStringsArray) => {
    sent.push(strings.join("?"));
    if (fail) return Promise.reject(new Error("relation does not exist"));
    return Promise.resolve(ret);
  };
  return { sent, db: { $queryRaw: tag([{ id: "00000000-0000-0000-0000-000000000001" }]), $executeRaw: tag(1) } as never };
}

describe("proposals", () => {
  it("a verifier's issue holds the proposal and leads its facts", () => {
    const h = withIssues(p(), ["not whole batches"]);
    expect(h).toMatchObject({ attention: "warn", issues: ["not whole batches"], facts: ["Held: not whole batches", "a fact"] });
    expect(withIssues(p(), [])).toEqual(p());
  });
});

describe("the runtime", () => {
  const job = (verify?: JobDef<{ db: never }>["verify"]): JobDef<{ db: never }> => ({
    agent: "kitchen-planner", id: "K3", due: () => true, verify,
    run: async () => ({ proposals: [p(), p({ key: "x:2" })] }),
  });

  it("runs the worker, the verifier, the log and the store", async () => {
    const { db, sent } = fakeDb();
    const out = await runJob(job((x) => (x.key === "x:2" ? ["too many batches"] : [])), { db });
    expect(out).toMatchObject({ status: "held", proposals: 2, held: 1, stored: true });
    expect(sent.some((s) => /insert into agent_run/.test(s))).toBe(true);
    expect(sent.filter((s) => /insert into agent_proposal/.test(s))).toHaveLength(2);
  });

  it("puts a lesson the owners kept on each proposal of its job (AL5)", async () => {
    const kept = { "allesson:kitchen-planner/K3/rice": { agent: "kitchen-planner", job: "K3", text: "Rice: people set more 3 times", keptBy: "Ammar Shahrin" } };
    let made: Proposal[] = [];
    const db = {
      $queryRaw: (strings: TemplateStringsArray) => Promise.resolve(/AppConfig/.test(strings.join("?")) ? [{ value: kept }] : [{ id: "00000000-0000-0000-0000-000000000001" }]),
      $executeRaw: (_s: TemplateStringsArray, ...v: unknown[]) => { const body = v.find((x) => typeof x === "string" && x.includes("facts")); if (body) made.push(JSON.parse(body as string)); return Promise.resolve(1); },
    } as never;
    made = [];
    await runJob(job(), { db });
    expect(made).toHaveLength(2);
    expect(made[0].facts).toEqual(["a fact", "Lesson kept by Ammar Shahrin: Rice: people set more 3 times"]);
  });

  it("a store that is not there yet never fails the job", async () => {
    const { db } = fakeDb(true);
    const out = await runJob(job(), { db });
    expect(out).toMatchObject({ status: "ok", proposals: 2, stored: false });
  });

  it("a worker that breaks is logged as failed", async () => {
    const { db, sent } = fakeDb();
    const out = await runJob({ ...job(), run: async () => { throw new Error("no outlets"); } }, { db });
    expect(out).toMatchObject({ status: "failed", error: "no outlets" });
    expect(sent.filter((s) => /insert into agent_run/.test(s))).toHaveLength(1);
  });
});

describe("Malaysian time", () => {
  it("reads the day and hour at UTC+8", () => {
    expect(mytDay(new Date("2026-10-26T16:30:00Z"))).toBe("2026-10-27");
    expect(mytHour(new Date("2026-10-26T22:00:00Z"))).toBe(6);
    expect(addDays("2026-10-31", 1)).toBe("2026-11-01");
  });

});

describe("pause", () => {
  it("a paused agent does no work: one held run, nothing stored (charter § 4.5)", async () => {
    const sent: string[] = [];
    let ran = false;
    const db = {
      $queryRaw: (strings: TemplateStringsArray, ...v: unknown[]) => {
        sent.push(strings.join("?"));
        return Promise.resolve(v.includes("agents:paused") ? [{ value: { "kitchen-planner": { by: "Ammar", at: "2026-10-30T02:00:00Z" } } }] : [{ id: "00000000-0000-0000-0000-000000000001" }]);
      },
      $executeRaw: () => Promise.resolve(1),
    } as never;
    const out = await runJob({ agent: "kitchen-planner", id: "K3", due: () => true, run: async () => { ran = true; return { proposals: [p()] }; } }, { db });
    expect(ran).toBe(false);
    expect(out).toMatchObject({ status: "held", note: "paused", proposals: 0, stored: false });
    expect(sent.filter((s) => /insert into agent_run/.test(s))).toHaveLength(1);
    expect(sent.some((s) => /insert into agent_proposal/.test(s))).toBe(false);
  });
});

describe("fire drills", () => {
  it("pass when a run was held while paused and nothing ran", () => {
    expect(drillResult([{ status: "held", note: "paused" }, { status: "held", note: "paused" }])).toEqual({ held: 2, passed: true });
  });
  it("fail when anything ran, and prove nothing when no run came due", () => {
    expect(drillResult([{ status: "held", note: "paused" }, { status: "ok", note: null }])).toEqual({ held: 1, passed: false });
    expect(drillResult([])).toEqual({ held: 0, passed: false });
  });
});
