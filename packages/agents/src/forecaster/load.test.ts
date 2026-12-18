import { describe, expect, it } from "vitest";
import { salesRows } from "./load";
import { assembleDays } from "./assemble";
import { F1_HOUR_UTC, F1_JOB } from "./jobs";

describe("Celsius sales into the Forecaster's days", () => {
  it("counts orders by Malaysian day and hour, and net sales by day", () => {
    const { seated, revenue } = salesRows([
      { ts: "2026-12-16T23:30:00Z", total: 12.5, units: 1 }, // 7:30 AM, 17 Dec
      { ts: "2026-12-17T00:10:00Z", total: 20, units: 1 },   // 8:10 AM
      { ts: "2026-12-17T00:40:00Z", total: 7.5, units: 1 },  // 8:40 AM
      { ts: "2026-12-17T16:30:00Z", total: 9, units: 1 },    // 12:30 AM, 18 Dec
      { ts: "not a time", total: 99, units: 1 },
    ]);
    const days = assembleDays({ seated, left: [], revenue, dishes: [], soldOut: [] }, "2026-12-17", "2026-12-18");
    expect(days[0].seated).toBe(3);
    expect(days[0].hourly[7]).toBe(1);
    expect(days[0].hourly[8]).toBe(2);
    expect(days[0].revenue).toBe(40);
    expect(days[0].left).toBe(0);
    expect(days[1]).toMatchObject({ seated: 1, revenue: 9 });
  });

  it("runs F1 at 5:00 AM Malaysian time only", async () => {
    const ctx = {} as never;
    expect(await F1_JOB.due(new Date(Date.UTC(2026, 11, 17, F1_HOUR_UTC, 0)), ctx)).toBe(true);
    expect(await F1_JOB.due(new Date(Date.UTC(2026, 11, 17, 22, 0)), ctx)).toBe(false);
  });
});
