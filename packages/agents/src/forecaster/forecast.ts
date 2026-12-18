// The Forecaster's arithmetic (pure; docs/agents/forecaster/birth-kit.md),
// ported unchanged from Gosamē on 18 Dec 2026 so both companies forecast the
// same way. The reads live in ./load.ts.
//
// At Celsius a "customer" here is an order (a receipt), since a coffee bar
// has no queue: seated = orders, left = 0, so demand = orders, and the hour
// ceiling is the most orders an outlet has taken in that hour. Revenue is net
// sales (what customers paid, after discounts). The words in ./scorecard.ts
// say orders.
//
// One forecast of demand per outlet, scored every morning:
//
//   demand   = customers seated + customers who left the queue (the room caps
//              seated customers on busy days, so seated alone under-forecasts)
//   day      = the recent level (last 7 usable days) x the weekday's shape x a
//              damped trend (half of the week-on-week change, at most ±20%), so
//              a fading opening buzz is not projected forever
//   baseline = the same weekday last week; the forecast must beat it
//   range    = the 10th–90th percentile of our own past misses (actual ÷
//              forecast), so an "80% range" is earned, not assumed; wide
//              (±25%) until there are enough misses to measure
//   hours    = the day x that weekday's hour shape; seated in an hour never
//              exceeds the most the room has seated in that hour, and the
//              overflow waits for the next hour, as the queue does
//   dishes   = forecast seated x portions per seated customer (last 7 usable
//              days); a dish off by decision is 0, a day it was off does not
//              count towards its rate
//   calendar = public holidays where most customers live (Kuala Lumpur and
//              Selangor) are left out of the normal-day averages; they,
//              holidays only in other states, school holidays, paydays (25th
//              to the 1st) and heavy rain (10 mm or more) each get their own
//              effect, measured on our own
//              days (actual ÷ what a normal day would have been). An effect is
//              used once it has been seen on 2 days; before that the forecast
//              says the effect is not known yet, and a holiday's range widens
//
// A number is offered to a user only when it has earned it (publishGate):
// it beats that user's current method, its ranges held, and it is narrow
// enough to change the decision. Otherwise the Forecaster withholds and says
// why; the user keeps its own method.

export type ForecastMeasure = "demand" | "seated" | "revenue";
export const FORECAST_MEASURES: readonly ForecastMeasure[] = ["demand", "seated", "revenue"];

/** One trading day at one outlet, in Malaysian time. */
export type ForecastDay = {
  /** YYYY-MM-DD (MYT) */
  date: string;
  /** customers seated */
  seated: number;
  /** customers who left the queue (cancelled or no-show) */
  left: number;
  /** revenue: bills paid with service charge, without SST, RM */
  revenue: number;
  /** customers seated per hour, 24 slots (MYT) */
  hourly: number[];
  /** portions sold per dish name */
  dishes: Record<string, number>;
  /** dishes off all day by decision (sold-out marks the owner meant) */
  offDishes?: string[];
  /** why this day is left out of the averages (early access, a one-off event) */
  unusual?: string | null;
  /** a public holiday where most customers live: left out of normal-day averages, measured as its own effect */
  holiday?: string | null;
  /** a public holiday only in other states (people travel): measured as its own effect */
  holidayElsewhere?: string | null;
  /** a school holiday where most customers live: measured as its own effect */
  schoolHoliday?: string | null;
  /** inside the month-end payday window (the 25th to the 1st) */
  payday?: boolean;
  /** rain over the day at the outlet, mm (null = not known) */
  rainMm?: number | null;
};

/** What the calendar and the weather say about a day being forecast. */
export type DayContext = Pick<ForecastDay, "holiday" | "holidayElsewhere" | "schoolHoliday" | "payday" | "rainMm">;

/** Rain from this much in a day counts as heavy rain. */
export const HEAVY_RAIN_MM = 10;
/** Days an effect must be seen on before it is used. */
export const MIN_EFFECT_DAYS = 2;
/** A holiday with no history: its range is this much wider. */
export const UNKNOWN_HOLIDAY_WIDEN = 1.5;

/** The month-end payday window: the 25th to the 1st. */
export function inPaydayWindow(date: string): boolean {
  const d = Number(date.slice(8, 10));
  return d >= 25 || d === 1;
}

export type Confidence = "sure" | "fairly sure" | "early sign";

export type MeasureForecast = { point: number; low: number; high: number };

export type DayForecast = {
  date: string;
  /** days ahead of the last day of history (1 = tomorrow) */
  horizon: number;
  method: "weekday-damped" | "baseline";
  demand: MeasureForecast;
  seated: MeasureForecast;
  revenue: MeasureForecast;
  /** demand and seated per hour (24 slots) */
  hourlyDemand: number[];
  hourlySeated: number[];
  /** portions per dish */
  dishes: Record<string, number>;
  confidence: Confidence;
  /** plain-words notes the verifier and the scorecard read */
  notes: string[];
};

const DAY = 86_400_000;
/** usable days that make the recent level */
export const LEVEL_DAYS = 7;
/** half of the week-on-week change is carried forward, at most ±20% */
export const TREND_DAMPING = 0.5;
export const TREND_CAP = 0.2;
/** the range before there are enough misses to measure it */
export const DEFAULT_SPREAD = 0.25;
/** misses needed before the range and the confidence come from our own record */
export const MIN_MISSES = 5;

export const demandOf = (d: Pick<ForecastDay, "seated" | "left">) => d.seated + d.left;
export const valueOf = (d: ForecastDay, m: ForecastMeasure) => (m === "demand" ? demandOf(d) : m === "seated" ? d.seated : d.revenue);

/** 0 = Sunday … 6 = Saturday, for a YYYY-MM-DD date. */
export function weekdayOf(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

export function addDaysIso(date: string, n: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0);
/** Normal days: not unusual, not a holiday. */
const usable = (days: ForecastDay[]) => days.filter((d) => !d.unusual && !d.holiday);

/** The q-quantile (0–1) of xs, linear between ranks. */
export function quantile(xs: number[], q: number): number {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const pos = (s.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return s[lo] + (s[hi] - s[lo]) * (pos - lo);
}

/** The same weekday last time it traded (usable days only); null if never. */
export function baselineFor(history: ForecastDay[], date: string, m: ForecastMeasure): number | null {
  const dow = weekdayOf(date);
  const same = usable(history).filter((d) => d.date < date && weekdayOf(d.date) === dow);
  return same.length ? valueOf(same[same.length - 1], m) : null;
}

/**
 * The weekday-damped point forecast for one measure, from usable history
 * (oldest first). Null when there is too little history (under 7 usable days,
 * or the weekday never seen).
 */
export function weekdayDamped(history: ForecastDay[], date: string, m: ForecastMeasure): number | null {
  const h = usable(history).filter((d) => d.date < date);
  if (h.length < LEVEL_DAYS) return null;
  const dow = weekdayOf(date);
  if (!h.some((d) => weekdayOf(d.date) === dow)) return null;
  const shape = weekdayShape(history.filter((d) => d.date < date), m);
  // the level with the weekday taken out, so a missing or extra weekday in the
  // window does not tilt it
  const deseason = (d: ForecastDay) => valueOf(d, m) / (shape[weekdayOf(d.date)] || 1);
  const level = mean(h.slice(-LEVEL_DAYS).map(deseason));
  // week-on-week change, damped and capped; none until two weeks of usable days
  let trend = 0;
  if (h.length >= 2 * LEVEL_DAYS) {
    const before = mean(h.slice(-2 * LEVEL_DAYS, -LEVEL_DAYS).map(deseason));
    if (before > 0) trend = Math.max(-TREND_CAP, Math.min(TREND_CAP, (level / before - 1) * TREND_DAMPING));
  }
  // the recent level sits ~3.5 days back; carry the trend to the target day
  const last = h[h.length - 1].date;
  const weeksAhead = ((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${last}T00:00:00Z`)) / DAY + 3.5) / 7;
  return Math.max(0, level * shape[dow] * (1 + trend * weeksAhead));
}

/**
 * Each weekday's size against an ordinary day (index 0 = Sunday), from whole
 * calendar weeks only: 7 consecutive days, all usable, counted back from the
 * last day. A week with a day left out is not used, so the shape is never
 * tilted by a weekday seen twice. With no whole week, every weekday is the
 * same day's share of the usable days seen (a rough shape, said so in notes).
 */
export function weekdayShape(history: ForecastDay[], m: ForecastMeasure): number[] {
  const byDate = new Map(history.map((d) => [d.date, d]));
  const sorted = [...history].sort((a, b) => a.date.localeCompare(b.date));
  const ratios: number[][] = Array.from({ length: 7 }, () => []);
  if (sorted.length) {
    for (let end = sorted[sorted.length - 1].date; end >= sorted[0].date; end = addDaysIso(end, -7)) {
      const week = Array.from({ length: 7 }, (_, i) => byDate.get(addDaysIso(end, -i)));
      if (week.some((d) => !d || d.unusual || d.holiday)) continue;
      const avg = mean(week.map((d) => valueOf(d as ForecastDay, m)));
      if (avg <= 0) continue;
      for (const d of week as ForecastDay[]) ratios[weekdayOf(d.date)].push(valueOf(d, m) / avg);
    }
  }
  if (ratios.every((r) => r.length)) return ratios.map(mean);
  // no whole week yet: same weekday's average against all usable days
  const u = usable(history);
  const overall = mean(u.map((d) => valueOf(d, m)));
  return Array.from({ length: 7 }, (_, w) => {
    const same = u.filter((d) => weekdayOf(d.date) === w).map((d) => valueOf(d, m));
    return same.length && overall > 0 ? mean(same) / overall : 1;
  });
}

/** Each weekday's share of seated customers by hour (falls back to every usable day). */
export function hourShape(history: ForecastDay[], dow: number): number[] {
  const h = usable(history);
  const pick = h.filter((d) => weekdayOf(d.date) === dow);
  const src = pick.length ? pick : h;
  const sums = new Array(24).fill(0);
  for (const d of src) d.hourly.forEach((v, i) => (sums[i] += v));
  const total = sums.reduce((s, x) => s + x, 0);
  return total > 0 ? sums.map((x) => x / total) : new Array(24).fill(0);
}

/** The most the room has seated in each hour (the observed ceiling). */
export function hourCapacity(history: ForecastDay[]): number[] {
  const cap = new Array(24).fill(0);
  for (const d of usable(history)) d.hourly.forEach((v, i) => (cap[i] = Math.max(cap[i], v)));
  return cap;
}

/**
 * Seated per hour from demand per hour: an hour seats at most its ceiling and
 * the overflow waits for the next hour (lost at close). A ceiling of 0 (never
 * seen) does not cap.
 */
export function seatByHour(demand: number[], cap: number[]): number[] {
  const out = new Array(24).fill(0);
  let carry = 0;
  for (let i = 0; i < 24; i++) {
    const want = demand[i] + carry;
    const room = cap[i] > 0 ? cap[i] : want;
    out[i] = Math.min(want, room);
    carry = want - out[i];
  }
  return out;
}

/** Portions per seated customer for each dish, over the last 7 usable days it was on. */
export function dishRates(history: ForecastDay[]): Record<string, number> {
  const h = usable(history).slice(-LEVEL_DAYS);
  const names = new Set(h.flatMap((d) => Object.keys(d.dishes)));
  const rates: Record<string, number> = {};
  for (const n of names) {
    const on = h.filter((d) => !(d.offDishes ?? []).includes(n));
    const seated = on.reduce((s, d) => s + d.seated, 0);
    rates[n] = seated > 0 ? on.reduce((s, d) => s + (d.dishes[n] ?? 0), 0) / seated : 0;
  }
  return rates;
}

/** Past misses as actual ÷ forecast, one per scored day. */
export type Miss = { measure: ForecastMeasure; ratio: number };

/** The range from our own misses; ±25% until there are enough of them. */
export function rangeFor(point: number, misses: number[]): MeasureForecast {
  if (misses.length < MIN_MISSES) return { point, low: point * (1 - DEFAULT_SPREAD), high: point * (1 + DEFAULT_SPREAD) };
  const lo = Math.min(1, quantile(misses, 0.1));
  const hi = Math.max(1, quantile(misses, 0.9));
  return { point, low: point * lo, high: point * hi };
}

/** How sure, from the record: the share off, and how many days it rests on. */
export function confidenceOf(wape: number | null, n: number): Confidence {
  if (wape == null || n < 7) return "early sign";
  if (wape <= 0.05 && n >= 14) return "sure";
  if (wape <= 0.12) return "fairly sure";
  return "early sign";
}

export type ForecastOptions = {
  /** the outlet's own misses so far, per measure (actual ÷ forecast) */
  misses?: Partial<Record<ForecastMeasure, number[]>>;
  /** recent share off on demand, and the days it rests on (for the confidence label) */
  record?: { wape: number | null; n: number };
  /** dishes off all day by decision on the target day */
  offDishes?: string[];
  /** the calendar and the weather on the target day */
  context?: DayContext;
};

export type EffectKind = "holiday" | "holiday elsewhere" | "school holiday" | "payday" | "heavy rain";
const EFFECT_KINDS: EffectKind[] = ["holiday", "holiday elsewhere", "school holiday", "payday", "heavy rain"];
export type Effect = { kind: EffectKind; ratio: number | null; days: number };

const isKind = (k: EffectKind, d: DayContext) =>
  k === "holiday" ? !!d.holiday
    : k === "holiday elsewhere" ? !d.holiday && !!d.holidayElsewhere
      : k === "school holiday" ? !d.holiday && !!d.schoolHoliday
        : k === "payday" ? !!d.payday
          : d.rainMm != null && d.rainMm >= HEAVY_RAIN_MM;

/**
 * An effect measured on our own days: for each past day of this kind, the
 * actual ÷ what a normal day would have been (the weekday method on the days
 * before it). Ratio null until seen on MIN_EFFECT_DAYS days.
 */
export function effectOf(history: ForecastDay[], kind: EffectKind, m: ForecastMeasure): Effect {
  const ratios: number[] = [];
  for (const d of history) {
    if (d.unusual || !isKind(kind, d)) continue;
    const normal = weekdayDamped(history.filter((x) => x.date < d.date), d.date, m);
    if (normal && normal > 0) ratios.push(valueOf(d, m) / normal);
  }
  return { kind, ratio: ratios.length >= MIN_EFFECT_DAYS ? mean(ratios) : null, days: ratios.length };
}

const EFFECT_WORDS: Record<EffectKind, string> = {
  holiday: "Holidays", "holiday elsewhere": "Holidays in other states", "school holiday": "School holidays",
  payday: "Paydays (25th to the 1st)", "heavy rain": "Days of heavy rain",
};

/** The forecast for one day from history (oldest first). Null with too little history. */
export function forecastDay(history: ForecastDay[], date: string, opts: ForecastOptions = {}): DayForecast | null {
  const h = history.filter((d) => d.date < date);
  if (!h.length) return null;
  const notes: string[] = [];
  const point = (m: ForecastMeasure) => {
    const wd = weekdayDamped(h, date, m);
    if (wd != null) return { v: wd, method: "weekday-damped" as const };
    const b = baselineFor(h, date, m);
    return b == null ? null : { v: b, method: "baseline" as const };
  };
  const d = point("demand");
  const s = point("seated");
  const r = point("revenue");
  if (!d || !s || !r) return null;
  if (d.method === "baseline") notes.push("Under 7 usable days: same weekday last week only.");

  // the calendar and the weather: known effects move the point; an unknown
  // holiday widens the range
  const ctx = opts.context ?? {};
  const factor: Record<ForecastMeasure, number> = { demand: 1, seated: 1, revenue: 1 };
  let widen = 1;
  for (const kind of EFFECT_KINDS) {
    if (!isKind(kind, ctx)) continue;
    const label = kind === "holiday" ? ctx.holiday ?? "Holiday"
      : kind === "holiday elsewhere" ? `${ctx.holidayElsewhere} (other states)`
        : kind === "school holiday" ? ctx.schoolHoliday ?? "School holiday"
          : kind === "payday" ? "Payday window" : `Heavy rain (${Math.round(ctx.rainMm ?? 0)} mm)`;
    const e = effectOf(h, kind, "demand");
    if (e.ratio == null) {
      notes.push(`${label}: effect not known yet (seen on ${e.days} ${e.days === 1 ? "day" : "days"}).`);
      if (kind === "holiday") widen = Math.max(widen, UNKNOWN_HOLIDAY_WIDEN);
      continue;
    }
    for (const m of FORECAST_MEASURES) factor[m] *= effectOf(h, kind, m).ratio ?? 1;
    const pct = Math.round((e.ratio - 1) * 100);
    notes.push(`${label}: ${EFFECT_WORDS[kind].toLowerCase()} so far ran ${Math.abs(pct)}% ${pct >= 0 ? "above" : "below"} a normal day (${e.days} days).`);
  }
  const range = (m: ForecastMeasure, v: number) => {
    const x = rangeFor(v, opts.misses?.[m] ?? []);
    return widen === 1 ? x : { point: x.point, low: Math.max(0, x.point - (x.point - x.low) * widen), high: x.point + (x.high - x.point) * widen };
  };
  const demandPoint = d.v * factor.demand;
  const demand = range("demand", demandPoint);
  // seated can never be more than demand
  const seated = range("seated", Math.min(s.v * factor.seated, demandPoint));
  const revenue = range("revenue", r.v * factor.revenue);

  const shape = hourShape(h, weekdayOf(date));
  const hourlyDemand = shape.map((x) => x * demand.point);
  const hourlySeatedRaw = seatByHour(hourlyDemand, hourCapacity(h));
  // hours add up to the day's seated point
  const rawTotal = hourlySeatedRaw.reduce((a, x) => a + x, 0);
  const hourlySeated = rawTotal > 0 ? hourlySeatedRaw.map((x) => (x * seated.point) / rawTotal) : hourlySeatedRaw;

  const off = new Set(opts.offDishes ?? []);
  const dishes: Record<string, number> = {};
  for (const [n, rate] of Object.entries(dishRates(h))) dishes[n] = off.has(n) ? 0 : rate * seated.point;

  const horizon = Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${h[h.length - 1].date}T00:00:00Z`)) / DAY);
  const misses = opts.misses?.demand ?? [];
  if (misses.length < MIN_MISSES) notes.push(`Range is ±${Math.round(DEFAULT_SPREAD * 100)}% until ${MIN_MISSES} days are scored.`);
  return {
    date, horizon, method: d.method, demand, seated, revenue, hourlyDemand, hourlySeated, dishes,
    confidence: confidenceOf(opts.record?.wape ?? null, opts.record?.n ?? 0), notes,
  };
}

// ─── The verifier's hard checks ──────────────────────────────────────────────

/** Problems that block a forecast from being published; empty = passes. */
export function verifyForecast(f: DayForecast, previous?: { date: string; demand: { point: number } } | null, reason?: string | null): string[] {
  const issues: string[] = [];
  const nums = [
    ...FORECAST_MEASURES.flatMap((m) => [f[m].point, f[m].low, f[m].high]),
    ...f.hourlyDemand, ...f.hourlySeated, ...Object.values(f.dishes),
  ];
  if (nums.some((x) => !Number.isFinite(x))) issues.push("A number is missing or not finite.");
  if (nums.some((x) => x < 0)) issues.push("A number is negative.");
  for (const m of FORECAST_MEASURES) {
    if (!(f[m].low <= f[m].point && f[m].point <= f[m].high)) issues.push(`${m}: the point is outside its range.`);
  }
  if (f.seated.point > f.demand.point + 1e-6) issues.push("Seated is more than demand.");
  if (f.hourlyDemand.length !== 24 || f.hourlySeated.length !== 24) issues.push("Hours are not 24.");
  const hourSum = f.hourlySeated.reduce((a, x) => a + x, 0);
  if (f.seated.point > 0 && Math.abs(hourSum - f.seated.point) > 0.5) issues.push("Hours do not add up to the day.");
  if (previous && previous.date === f.date && previous.demand.point > 0) {
    const move = Math.abs(f.demand.point / previous.demand.point - 1);
    if (move > 0.3 && !reason) issues.push(`Demand moved ${Math.round(move * 100)}% from the last forecast with no reason given.`);
  }
  return issues;
}

// ─── Scoring and the replay ──────────────────────────────────────────────────

/** Total absolute miss ÷ total actual ("how far off"); null with no actuals. */
export function wape(pairs: { actual: number; forecast: number }[]): number | null {
  const act = pairs.reduce((s, p) => s + Math.abs(p.actual), 0);
  return act > 0 ? pairs.reduce((s, p) => s + Math.abs(p.actual - p.forecast), 0) / act : null;
}

/** Running high (+) or low (−): total (forecast − actual) ÷ total actual. */
export function bias(pairs: { actual: number; forecast: number }[]): number | null {
  const act = pairs.reduce((s, p) => s + p.actual, 0);
  return act > 0 ? pairs.reduce((s, p) => s + (p.forecast - p.actual), 0) / act : null;
}

export type ReplayRow = {
  date: string;
  measure: ForecastMeasure;
  actual: number;
  forecast: number;
  low: number;
  high: number;
  baseline: number | null;
  inRange: boolean;
  method: DayForecast["method"];
  confidence: Confidence;
};

export type ReplaySummary = {
  measure: ForecastMeasure;
  days: number;
  wape: number | null;
  baselineWape: number | null;
  bias: number | null;
  /** share of days the actual fell inside the range */
  coverage: number | null;
  beatsBaseline: boolean;
};

/**
 * Re-forecast each scorable day using only the days before it (horizon days
 * ahead: 1 = the evening before), and score it against what happened. Days
 * marked unusual are never scored and never count as history.
 */
export function replay(days: ForecastDay[], horizon = 1): { rows: ReplayRow[]; summary: ReplaySummary[] } {
  const sorted = [...days].sort((a, b) => a.date.localeCompare(b.date));
  const rows: ReplayRow[] = [];
  const misses: Record<ForecastMeasure, number[]> = { demand: [], seated: [], revenue: [] };
  const scored: { actual: number; forecast: number }[] = [];
  for (const target of sorted) {
    if (target.unusual) continue;
    const cutoff = addDaysIso(target.date, -horizon);
    const history = sorted.filter((d) => d.date <= cutoff);
    const f = forecastDay(history, target.date, {
      misses: { ...misses },
      record: { wape: wape(scored.slice(-14)), n: scored.length },
      offDishes: target.offDishes,
      context: { holiday: target.holiday, holidayElsewhere: target.holidayElsewhere, schoolHoliday: target.schoolHoliday, payday: target.payday, rainMm: target.rainMm },
    });
    if (!f) continue;
    for (const m of FORECAST_MEASURES) {
      const actual = valueOf(target, m);
      rows.push({
        date: target.date, measure: m, actual, forecast: f[m].point, low: f[m].low, high: f[m].high,
        baseline: baselineFor(history, target.date, m), inRange: actual >= f[m].low && actual <= f[m].high,
        method: f.method, confidence: f.confidence,
      });
      if (f[m].point > 0) misses[m].push(actual / f[m].point);
    }
    scored.push({ actual: demandOf(target), forecast: f.demand.point });
  }
  const summary = FORECAST_MEASURES.map((m): ReplaySummary => {
    const r = rows.filter((x) => x.measure === m);
    const withBase = r.filter((x) => x.baseline != null);
    const w = wape(withBase.map((x) => ({ actual: x.actual, forecast: x.forecast })));
    const bw = wape(withBase.map((x) => ({ actual: x.actual, forecast: x.baseline as number })));
    return {
      measure: m, days: r.length, wape: wape(r.map((x) => ({ actual: x.actual, forecast: x.forecast }))), baselineWape: bw,
      bias: bias(r.map((x) => ({ actual: x.actual, forecast: x.forecast }))),
      coverage: r.length ? r.filter((x) => x.inRange).length / r.length : null,
      // a tie is not a win (with one week of history the method equals the baseline)
      beatsBaseline: w != null && bw != null && w < bw - 1e-6,
    };
  });
  return { rows, summary };
}

// ─── The publish gate ────────────────────────────────────────────────────────

export type GateInput = {
  /** scored days behind the record */
  days: number;
  /** the Forecaster's share off, and the user's current method's, on the same days */
  wape: number | null;
  currentWape: number | null;
  /** share of days inside the 80% range */
  coverage: number | null;
  /** the range's typical width as a share of the point (high − low) ÷ point */
  width: number;
  /** the widest range that still changes this user's decision */
  maxWidth: number;
};

/** Days of record before any number is offered. */
export const GATE_MIN_DAYS = 14;

/** Offer the number, or withhold it with the reason in plain words. */
export function publishGate(g: GateInput): { publish: boolean; reason: string } {
  if (g.days < GATE_MIN_DAYS) return { publish: false, reason: `Only ${g.days} days scored; I need ${GATE_MIN_DAYS} before you rely on me.` };
  if (g.wape == null || g.currentWape == null) return { publish: false, reason: "Nothing to compare yet." };
  if (g.wape >= g.currentWape) {
    return { publish: false, reason: `My last ${g.days} days were not better than your usual method (${pctText(g.wape)} off against ${pctText(g.currentWape)}). Keep using it.` };
  }
  if (g.coverage == null || g.coverage < 0.7) return { publish: false, reason: "My ranges held too rarely to be trusted yet." };
  if (g.width > g.maxWidth) return { publish: false, reason: `My range is ±${pctText(g.width / 2)}, too wide to change this decision.` };
  return { publish: true, reason: `${pctText(g.wape)} off over ${g.days} days, against ${pctText(g.currentWape)} for your usual method.` };
}

const pctText = (x: number) => `${Math.round(x * 100)}%`;
