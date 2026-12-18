import { describe, expect, it } from "vitest";
import { ordersScorecard, dayWords, missWords, revenueScorecard } from "./scorecard";

describe("the Forecaster's scorecard words", () => {
  it("writes dates and misses plainly", () => {
    expect(dayWords("2026-10-24")).toBe("Sat 24 Oct");
    expect(missWords(902, 984)).toBe("9% high");
    expect(missWords(751, 661)).toBe("12% low");
    expect(missWords(800, 800)).toBe("spot on");
  });

  it("scores yesterday against the baseline, then gives today with a range, and says it is practice", () => {
    const s = ordersScorecard({
      yesterday: "2026-10-24", orders: 902, today: "2026-10-25", shadow: true,
      demand: { actual: 902, forecast: 984, low: 818, high: 1031, baseline: 984 },
      forecast: { point: 760, low: 570, high: 950, confidence: "early sign" },
    });
    expect(s).toBe(
      "Sat 24 Oct: 902 orders. I said 984 (818–1,031): 9% high, inside my range. " +
        "Same day last week would have said 984 (9% high). Sun 25 Oct: 760 (570–950) orders, early sign. " +
        "Practice run: nothing uses my numbers until they beat last week's.",
    );
  });

  it("says so when there was nothing to score", () => {
    expect(ordersScorecard({ yesterday: "2026-10-24", orders: 830, today: "2026-10-25", shadow: false, demand: null, forecast: null }))
      .toBe("Sat 24 Oct: 830 orders. I had no forecast for it yet, so there is nothing to score.");
  });

  it("keeps net sales for its own line", () => {
    expect(revenueScorecard({ yesterday: "2026-10-24", today: "2026-10-25", forecast: null, revenue: { actual: 44224, forecast: 46600, low: null, high: null, baseline: null } }))
      .toBe("Net sales Sat 24 Oct: RM 44,224. I said RM 46,600: 5% high.");
    expect(revenueScorecard({ yesterday: "2026-10-24", today: "2026-10-25", forecast: null, revenue: null })).toBeNull();
  });
});

describe("the calendar in the scorecard", () => {
  it("adds what the calendar says about today", () => {
    const s = ordersScorecard({
      yesterday: "2026-11-07", orders: 800, today: "2026-11-08", shadow: false, demand: null,
      forecast: { point: 700, low: 450, high: 950, confidence: "early sign" },
      context: "Deepavali: effect not known yet (seen on 0 days).",
    });
    expect(s.endsWith("Sun 8 Nov: 700 (450–950) orders, early sign. Deepavali: effect not known yet (seen on 0 days).")).toBe(true);
  });
});
