// Expired cards count as declined (charter § 3): what nobody answered by its deadline closes, and a job
// that asks again with a deadline still ahead opens it again.
import { describe, expect, it } from "vitest";
import { EXPIRY_GRACE_MS, expireProposals, saveProposals, type Proposal } from "../index";

const sqlOf = () => {
  const seen: { sql: string; values: unknown[] }[] = [];
  const db = {
    $executeRaw: (s: TemplateStringsArray, ...values: unknown[]) => { seen.push({ sql: s.join("?"), values }); return Promise.resolve(s.join("?").includes("set status = 'expired'") ? 7 : 1); },
    $queryRaw: () => Promise.resolve([]),
  };
  return { seen, db: db as never };
};

describe("expireProposals", () => {
  it("closes open and held items past their deadline and its grace, as expired, with no person on them", async () => {
    const { seen, db } = sqlOf();
    const now = new Date("2026-12-18T10:00:00Z");
    expect(await expireProposals(db, now)).toBe(7);
    const update = seen.find((s) => s.sql.includes("set status = 'expired'"))!;
    expect(update.sql).toContain("status in ('open', 'held')");
    expect(update.sql).toContain("expires_at is not null");
    expect(update.values).toEqual([new Date(now.getTime() - EXPIRY_GRACE_MS)]);
    // no decision row: nobody decided, and an agent's memory of people's answers stays theirs
    expect(seen.some((s) => s.sql.includes("agent_decision"))).toBe(false);
  });

  it("says when it could not write, and never throws", async () => {
    const db = { $executeRaw: () => Promise.reject(new Error("down")), $queryRaw: () => Promise.resolve([]) } as never;
    expect(await expireProposals(db)).toBeNull();
  });
});

describe("saveProposals after expiry", () => {
  it("opens an expired item again only when its job asks again with a deadline still ahead", async () => {
    const { seen, db } = sqlOf();
    const p: Proposal = { key: "k", agent: "a", job: "J", outletId: null, level: "L1", title: "t", label: "l", summary: "s", attention: "info", facts: [], decider: "d", actions: [], expiresAt: "2026-12-19T00:00:00Z" };
    await saveProposals(db, [p]);
    expect(seen[0].sql).toContain("agent_proposal.status = 'expired' and excluded.expires_at is not null and excluded.expires_at > now()");
  });
});
