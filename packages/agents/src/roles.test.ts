import { describe, expect, it } from "vitest";
import { ROLES, ROLE_KEYS, roleOfAutomation } from "./roles";

// Every automation seeded into agent_registry (supabase/migrations 081, 083,
// 100; prisma migration 20260726_hr_ops_agent_seed). Each belongs to exactly
// one role, so the /agents page can group them all.
const SEEDED = [
  "finance_ap_agent", "finance_ap_match_apply", "finance_gl_post", "finance_eod",
  "reviews_auto_reply", "reviews_negative_drafts", "reviews_daily_snapshot",
  "sms_lifecycle_loops", "round_gap_loop", "campaigns_auto", "order_loyalty_pushes",
  "friday_marketing_loop", "loyalty_pool_tuner",
  "procurement_supplier_chat", "procurement_verifier", "procurement_pop_verifier",
  "hr_schedule_generator", "hr_attendance_auto_close", "hr_deactivate_resigned",
  "celsius_overview", "ops_nudges", "ops_pulse", "ops_scoreboard", "labour_variance",
  "pos_poster_autopilot", "pos_pairing_tuner", "par_levels_recalc", "consumption_engine",
  "stock_count_auto_approve", "finance_warehouse", "marketing_strategist", "ops_intelligence",
  "hr_ops_agent",
];

describe("roles", () => {
  it("lists every role key once, in the same order as ROLE_KEYS", () => {
    expect(ROLES.map((r) => r.key)).toEqual([...ROLE_KEYS]);
  });

  it("gives every seeded automation exactly one role", () => {
    for (const key of SEEDED) {
      expect(ROLES.filter((r) => r.takesOver.includes(key)).map((r) => r.key), key).toHaveLength(1);
    }
    expect(roleOfAutomation("finance_gl_post")?.name).toBe("Controller");
  });

  it("names only automations that were seeded", () => {
    for (const r of ROLES) for (const k of r.takesOver) expect(SEEDED, `${r.key}: ${k}`).toContain(k);
  });

  it("keeps money and published work out of L3 at birth", () => {
    for (const k of ["payables", "buyer", "reputation", "growth"]) {
      expect(ROLES.find((r) => r.key === k)!.startsAt).not.toBe("L3");
    }
  });
});
