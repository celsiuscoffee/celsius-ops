import { describe, expect, it } from "vitest";
import {
  addDaysIso, baselineFor, bias, confidenceOf, dishRates, effectOf, forecastDay, hourShape, inPaydayWindow, publishGate, quantile, rangeFor, replay,
  seatByHour, verifyForecast, wape, weekdayDamped, weekdayOf, type ForecastDay,
} from "./forecast";

// A Monday-first week of synthetic days: weekends busier, lunch and dinner peaks.
const START = "2026-10-12"; // a Monday
const SHAPE = [0.9, 0.9, 0.95, 1, 1.1, 1.2, 1.15]; // Mon..Sun
const hours = (total: number) => {
  const h = new Array(24).fill(0);
  const peaks: Record<number, number> = { 11: 0.12, 12: 0.12, 13: 0.12, 14: 0.08, 15: 0.06, 16: 0.06, 17: 0.08, 18: 0.12, 19: 0.12, 20: 0.08, 21: 0.04 };
  for (const [k, v] of Object.entries(peaks)) h[Number(k)] = total * v;
  return h;
};
function makeDays(n: number, level = 700, weeklyGrowth = 0): ForecastDay[] {
  return Array.from({ length: n }, (_, i) => {
    const date = addDaysIso(START, i);
    const seated = level * SHAPE[i % 7] * (1 + weeklyGrowth) ** Math.floor(i / 7);
    return { date, seated, left: seated * 0.05, revenue: seated * 50, hourly: hours(seated), dishes: { "Rice Bowl": seated * 0.9, "Steamed Eggs": seated * 0.1 } };
  });
}

describe("calendar helpers", () => {
  it("knows the weekday and adds days", () => {
    expect(weekdayOf("2026-10-12")).toBe(1);
    expect(addDaysIso("2026-10-31", 1)).toBe("2026-11-01");
  });
  it("takes quantiles between ranks", () => {
    expect(quantile([1, 2, 3, 4, 5], 0.5)).toBe(3);
    expect(quantile([1, 2], 0.5)).toBe(1.5);
  });
});

describe("point forecasts", () => {
  const days = makeDays(14);
  it("the baseline is the same weekday last time", () => {
    expect(baselineFor(days, addDaysIso(START, 14), "seated")).toBeCloseTo(days[7].seated);
  });
  it("needs a week of usable history", () => {
    expect(weekdayDamped(days.slice(0, 6), addDaysIso(START, 7), "seated")).toBeNull();
  });
  it("recovers a steady weekly pattern exactly", () => {
    const f = weekdayDamped(days, addDaysIso(START, 19), "seated"); // a Saturday
    expect(f).toBeCloseTo(700 * SHAPE[5], 0);
  });
  it("damps a fall: carries half the week-on-week change, not all of it", () => {
    const falling = makeDays(14, 800, -0.1);
    const target = addDaysIso(START, 14); // Monday of week 3
    const truth = 800 * 0.9 * 0.81;
    const f = weekdayDamped(falling, target, "seated")!;
    expect(f).toBeLessThan(800 * 0.9 * 0.9); // lower than last week's Monday
    expect(f).toBeGreaterThan(truth * 0.9); // not chasing the fall all the way
  });
  it("leaves unusual days out of the averages", () => {
    const d = makeDays(14);
    d[13] = { ...d[13], seated: 5000, unusual: "one-off event" };
    expect(weekdayDamped(d, addDaysIso(START, 20), "seated")).toBeCloseTo(700 * SHAPE[6], -1);
  });
});

describe("hours and dishes", () => {
  it("hour shape sums to one", () => {
    expect(hourShape(makeDays(7), 1).reduce((a, x) => a + x, 0)).toBeCloseTo(1);
  });
  it("the room caps an hour and the overflow waits for the next", () => {
    expect(seatByHour([0, 10, 2, ...new Array(21).fill(0)], [0, 6, 6, ...new Array(21).fill(0)]).slice(0, 4)).toEqual([0, 6, 6, 0]);
  });
  it("a day the dish was off does not count towards its rate", () => {
    const d = makeDays(7);
    d[6] = { ...d[6], dishes: { "Rice Bowl": d[6].seated * 0.9 }, offDishes: ["Steamed Eggs"] };
    expect(dishRates(d)["Steamed Eggs"]).toBeCloseTo(0.1);
  });
  it("a dish off by decision is forecast at zero", () => {
    const f = forecastDay(makeDays(14), addDaysIso(START, 14), { offDishes: ["Steamed Eggs"] })!;
    expect(f.dishes["Steamed Eggs"]).toBe(0);
    expect(f.dishes["Rice Bowl"]).toBeGreaterThan(0);
  });
});

describe("ranges and confidence", () => {
  it("is ±25% until five misses are scored", () => {
    expect(rangeFor(100, [1, 1])).toEqual({ point: 100, low: 75, high: 125 });
  });
  it("comes from our own misses after that, always holding the point", () => {
    const r = rangeFor(100, [0.9, 0.95, 1, 1.05, 1.1, 1.02]);
    expect(r.low).toBeLessThan(100);
    expect(r.high).toBeGreaterThan(100);
    expect(r.high - r.low).toBeLessThan(25);
  });
  it("says early sign until the record is long and good", () => {
    expect(confidenceOf(0.03, 5)).toBe("early sign");
    expect(confidenceOf(0.03, 20)).toBe("sure");
    expect(confidenceOf(0.1, 10)).toBe("fairly sure");
    expect(confidenceOf(0.2, 30)).toBe("early sign");
  });
});

describe("the verifier", () => {
  const f = forecastDay(makeDays(14), addDaysIso(START, 14))!;
  it("passes a sound forecast", () => {
    expect(verifyForecast(f)).toEqual([]);
  });
  it("blocks negatives, seated above demand and hours that do not add up", () => {
    const bad = { ...f, seated: { point: f.demand.point + 50, low: 0, high: f.demand.point + 100 }, hourlySeated: f.hourlySeated.map((x, i) => (i === 12 ? -1 : x)) };
    const issues = verifyForecast(bad);
    expect(issues).toContain("A number is negative.");
    expect(issues).toContain("Seated is more than demand.");
    expect(issues).toContain("Hours do not add up to the day.");
  });
  it("blocks a big move from the last forecast unless a reason is given", () => {
    const moved = { ...f, demand: { point: f.demand.point * 1.5, low: f.demand.low * 1.5, high: f.demand.high * 1.5 } };
    expect(verifyForecast(moved, f).some((x) => x.includes("no reason"))).toBe(true);
    expect(verifyForecast(moved, f, "big group booked")).not.toContainEqual(expect.stringContaining("no reason"));
  });
});

describe("scoring, replay and the gate", () => {
  it("measures how far off and which way", () => {
    expect(wape([{ actual: 100, forecast: 90 }, { actual: 100, forecast: 120 }])).toBeCloseTo(0.15);
    expect(bias([{ actual: 100, forecast: 90 }, { actual: 100, forecast: 120 }])).toBeCloseTo(0.05);
  });
  it("replays only on the days before each target, and is exact on a steady pattern", () => {
    const { rows, summary } = replay(makeDays(21));
    expect(rows.every((r) => r.date >= addDaysIso(START, 7))).toBe(true);
    const demand = summary.find((s) => s.measure === "demand")!;
    expect(demand.wape).toBeCloseTo(0, 5);
    expect(demand.coverage).toBe(1);
  });
  it("withholds until it has earned it, and says why", () => {
    expect(publishGate({ days: 6, wape: 0.05, currentWape: 0.1, coverage: 0.8, width: 0.2, maxWidth: 0.3 }).publish).toBe(false);
    const worse = publishGate({ days: 20, wape: 0.12, currentWape: 0.1, coverage: 0.8, width: 0.2, maxWidth: 0.3 });
    expect(worse.publish).toBe(false);
    expect(worse.reason).toContain("Keep using it");
    expect(publishGate({ days: 20, wape: 0.08, currentWape: 0.1, coverage: 0.5, width: 0.2, maxWidth: 0.3 }).publish).toBe(false);
    expect(publishGate({ days: 20, wape: 0.08, currentWape: 0.1, coverage: 0.8, width: 0.5, maxWidth: 0.3 }).publish).toBe(false);
    expect(publishGate({ days: 20, wape: 0.08, currentWape: 0.1, coverage: 0.8, width: 0.2, maxWidth: 0.3 }).publish).toBe(true);
  });
});

describe("the calendar and the weather", () => {
  it("knows the payday window", () => {
    expect(inPaydayWindow("2026-10-25")).toBe(true);
    expect(inPaydayWindow("2026-11-01")).toBe(true);
    expect(inPaydayWindow("2026-11-02")).toBe(false);
  });
  it("leaves holidays out of the normal-day averages", () => {
    const d = makeDays(14);
    d[13] = { ...d[13], seated: 5000, holiday: "Deepavali" };
    expect(weekdayDamped(d, addDaysIso(START, 20), "seated")).toBeCloseTo(700 * SHAPE[6], -1);
  });
  it("says an unseen holiday's effect is not known and widens its range", () => {
    const d = makeDays(14);
    const plain = forecastDay(d, addDaysIso(START, 14))!;
    const hol = forecastDay(d, addDaysIso(START, 14), { context: { holiday: "Deepavali" } })!;
    expect(hol.demand.point).toBeCloseTo(plain.demand.point);
    expect(hol.demand.high - hol.demand.low).toBeCloseTo((plain.demand.high - plain.demand.low) * 1.5);
    expect(hol.notes.some((n) => n.startsWith("Deepavali: effect not known yet"))).toBe(true);
  });
  it("uses an effect once seen on two days", () => {
    const d = makeDays(21).map((x, i) => (i === 15 || i === 18 ? { ...x, rainMm: 25, seated: x.seated * 0.8, left: x.left * 0.8, revenue: x.revenue * 0.8 } : x));
    const e = effectOf(d, "heavy rain", "demand");
    expect(e.days).toBe(2);
    expect(e.ratio).toBeLessThan(0.9);
    const f = forecastDay(d, addDaysIso(START, 21), { context: { rainMm: 30 } })!;
    const dry = forecastDay(d, addDaysIso(START, 21))!;
    expect(f.demand.point).toBeLessThan(dry.demand.point * 0.9);
    expect(f.notes.some((n) => n.includes("days of heavy rain so far ran"))).toBe(true);
  });
});

describe("holidays elsewhere and school holidays", () => {
  it("measures them without leaving them out of the averages", () => {
    const d = makeDays(14).map((x, i) => (i === 13 ? { ...x, schoolHoliday: "Cuti Akhir Persekolahan" } : x));
    expect(weekdayDamped(d, addDaysIso(START, 20), "seated")).toBeCloseTo(700 * SHAPE[6], -1);
    const f = forecastDay(d, addDaysIso(START, 14), { context: { schoolHoliday: "Cuti Akhir Persekolahan", holidayElsewhere: "Hari Keputeraan Sultan Johor" } })!;
    expect(f.notes.some((n) => n.startsWith("Cuti Akhir Persekolahan: effect not known yet (seen on 1 day)"))).toBe(true);
    expect(f.notes.some((n) => n.startsWith("Hari Keputeraan Sultan Johor (other states): effect not known yet"))).toBe(true);
  });
  it("a holiday where customers live outranks the others on the same day", () => {
    const f = forecastDay(makeDays(14), addDaysIso(START, 14), { context: { holiday: "Hari Malaysia", schoolHoliday: "Cuti Penggal 2", holidayElsewhere: "x" } })!;
    expect(f.notes.filter((n) => n.includes("effect not known yet")).length).toBe(1);
  });
});
