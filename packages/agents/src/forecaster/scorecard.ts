// The Forecaster's morning scorecard (job F4, docs/agents/forecaster/birth-kit.md).
// Pure: numbers in, plain words out. Misses first, always against the
// baseline; orders for everyone, net sales only for readers of the money
// reports. In shadow, every scorecard says nothing uses the numbers yet.

export type ScoreLine = { actual: number; forecast: number; low: number | null; high: number | null; baseline: number | null };
export type TodayLine = { point: number; low: number; high: number; confidence: string };

const n0 = (x: number) => Math.round(x).toLocaleString("en-MY");
const rm = (x: number) => `RM ${n0(x)}`;
/** "Sat 24 Oct" for a YYYY-MM-DD date. */
export function dayWords(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  return `${d.toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" })} ${d.getUTCDate()} ${d.toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" })}`;
}
/** "9% high", "3% low", "spot on" */
export function missWords(actual: number, forecast: number): string {
  if (actual <= 0) return "nothing to compare";
  const off = Math.round(((forecast - actual) / actual) * 100);
  return off === 0 ? "spot on" : `${Math.abs(off)}% ${off > 0 ? "high" : "low"}`;
}
const range = (lo: number | null, hi: number | null, f: (x: number) => string) => (lo != null && hi != null ? ` (${f(lo)}–${f(hi)})` : "");

/** For everyone: yesterday's orders scored, today's forecast. */
export function ordersScorecard(p: { yesterday: string; demand: ScoreLine | null; today: string; forecast: TodayLine | null; shadow: boolean; context?: string | null; orders: number }): string {
  const parts: string[] = [];
  if (p.demand) {
    const d = p.demand;
    const inRange = d.low != null && d.high != null && d.actual >= d.low && d.actual <= d.high;
    parts.push(
      `${dayWords(p.yesterday)}: ${n0(d.actual)} orders. ` +
        `I said ${n0(d.forecast)}${range(d.low, d.high, n0)}: ${missWords(d.actual, d.forecast)}${inRange ? ", inside my range" : ", outside my range"}.` +
        (d.baseline != null ? ` Same day last week would have said ${n0(d.baseline)} (${missWords(d.actual, d.baseline)}).` : ""),
    );
  } else {
    parts.push(`${dayWords(p.yesterday)}: ${n0(p.orders)} orders. I had no forecast for it yet, so there is nothing to score.`);
  }
  if (p.forecast) parts.push(`${dayWords(p.today)}: ${n0(p.forecast.point)}${range(p.forecast.low, p.forecast.high, n0)} orders, ${p.forecast.confidence}.`);
  if (p.forecast && p.context) parts.push(p.context);
  if (p.shadow) parts.push("Practice run: nothing uses my numbers until they beat last week's.");
  return parts.join(" ");
}

/** For readers of the money reports: net sales scored and forecast. */
export function revenueScorecard(p: { yesterday: string; revenue: ScoreLine | null; today: string; forecast: TodayLine | null }): string | null {
  const parts: string[] = [];
  if (p.revenue) {
    const r = p.revenue;
    parts.push(`Net sales ${dayWords(p.yesterday)}: ${rm(r.actual)}. I said ${rm(r.forecast)}${range(r.low, r.high, rm)}: ${missWords(r.actual, r.forecast)}.`);
  }
  if (p.forecast) parts.push(`${dayWords(p.today)}: ${rm(p.forecast.point)}${range(p.forecast.low, p.forecast.high, rm)}, ${p.forecast.confidence}.`);
  return parts.length ? parts.join(" ") : null;
}
