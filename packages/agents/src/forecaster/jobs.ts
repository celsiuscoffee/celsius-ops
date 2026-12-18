// The Forecaster's F1 on the runtime (../core/run.ts): one run a day at
// 5:00 AM Malaysian time, on the agents' runner (backoffice /api/cron/agents,
// which hands in the sales as ctx.sales). Logged once, with the forecasts its
// verifier held as exceptions. Its outcomes are scored in its own table
// (forecast_score), against the actual day and the same-weekday baseline.
import type { JobDef } from "../core/run";
import type { AgentsCtx } from "../jobs";
import { runForecaster, type OutletResult } from "./run";

/** 5:00 AM MYT is 21:00 UTC the day before. */
export const F1_HOUR_UTC = 21;

export const F1_JOB: JobDef<AgentsCtx> = {
  agent: "forecaster", id: "F1",
  due: (now) => now.getUTCHours() === F1_HOUR_UTC,
  run: async ({ db, sales }, now) => {
    if (!sales) return { proposals: [], status: "failed", issues: ["The runner gave the Forecaster no sales to read."] };
    const r = await runForecaster(db, sales, now);
    if (!r.ready) return { proposals: [], status: "failed", issues: ["The forecast tables are not there yet (migration 20261218_forecast)."], data: r };
    const runs = r.outlets.flatMap((o: OutletResult) => o.runs);
    const held = runs.filter((x) => x.issues.length);
    return {
      proposals: [], items: runs.length, exceptions: held.length,
      issues: [...new Set(held.flatMap((x) => x.issues))],
      note: r.outlets.map((o) => `${o.outlet}: ${o.runs.length} days forecast, ${o.scored} scored`).join(" · ") || "No outlet took an order in the last 60 days",
      data: r,
    };
  },
};
