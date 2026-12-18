// Folding away what nobody reads (owner, 30 Nov 2026): a job nobody decided in 14 days, nine in ten of whose items ran
// out unread, leaves the Inbox; money and the Agents Leader's promotions never fold; the owners can have any back.
import { describe, expect, it } from "vitest";
import { foldedJobs, foldWords, parseLoud, type JobNoise } from "./noise";

const job = (key: string, over: Partial<JobNoise> = {}): JobNoise => {
  const [agent, id] = key.split("/");
  return { key, agent, job: id, label: "Roster edits, checked", items: 34, unread: 33, byPerson: 0, ...over };
};

describe("which jobs fold", () => {
  it("folds a job almost never read, as on 30 Nov (Roster checks 33 of 34 ran out unread)", () => {
    expect(foldedJobs([job("workforce/W1C")], new Set()).map((j) => j.key)).toEqual(["workforce/W1C"]);
  });
  it("keeps one a person decided even once, one read often enough, one with too few items to judge", () => {
    expect(foldedJobs([
      job("host/H1", { items: 14, unread: 13, byPerson: 1 }),
      job("kitchen-planner/K1", { items: 47, unread: 36 }),
      job("workforce/W5", { items: 7, unread: 7 }),
    ], new Set())).toEqual([]);
  });
  it("never folds money, the Agents Leader's promotions, or what the owners asked to see", () => {
    expect(foldedJobs([job("payables/P1"), job("agents-leader/AL4"), job("workforce/W2")], new Set(["workforce/W2"]))).toEqual([]);
  });
});

describe("the fold card", () => {
  it("names each job and says urgent warnings still come", () => {
    const w = foldWords([job("workforce/W1C"), job("workforce/W2", { label: "Short on shift", items: 22, unread: 22 })]);
    expect(w.title).toBe("2 kinds of card folded away");
    expect(w.lines[0]).toBe("Roster edits, checked: 33 of 34 ran out unread in 14 days");
    expect(w.lines.at(-1)).toMatch(/urgent still comes here/);
  });
  it("reads the owners' list of jobs to keep", () => {
    expect([...parseLoud({ jobs: ["workforce/W2", 3] })]).toEqual(["workforce/W2"]);
    expect(parseLoud(null).size).toBe(0);
  });
});
