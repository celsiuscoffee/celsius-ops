// The Forecaster's daily run (F1, 5:00 AM MYT, on the agents' runner), ported
// from Gosamē on 18 Dec 2026. For every outlet that traded in the last 60 days,
//   1. score the days it forecast that have now happened (forecast_score),
//   2. forecast today and the next 6 days, each checked by the verifier's hard
//      checks before it is kept (forecast_run + forecast_line; a run that fails
//      is kept too, marked not published, with its issues),
//   3. write the morning scorecard (orders, and net sales for readers of the
//      money reports), kept with the run for the morning brief.
// It is in shadow (L1): nothing reads these numbers until they beat the
// method each user has today (the labour gate's revenue-forecast.ts).
// Tables: packages/db/prisma/migrations/20261218_forecast.
import { Prisma } from "@prisma/client";
import {
  FORECAST_MEASURES, addDaysIso, baselineFor, forecastDay, inPaydayWindow, valueOf, verifyForecast, wape,
  type DayForecast, type ForecastDay, type ForecastMeasure,
} from "./forecast";
import { loadCalendar, loadForecastDays, type ForecastDb, type ForecastOutlet, type ForecastSales } from "./load";
import { rainByDay } from "./weather";
import { ordersScorecard, revenueScorecard, type ScoreLine } from "./scorecard";

export const ENGINE_VERSION = "forecast@1 weekday-damped";
/** today and the next 6 days */
export const DAYS_AHEAD = 7;
/** history read for each run */
const HISTORY_DAYS = 120;
/** misses that make the range (horizon 1) */
const MISS_WINDOW_DAYS = 28;
/** the Forecaster is in shadow until promoted (docs/agents/agents-charter.md) */
export const SHADOW = true;
/** an outlet is forecast when it took an order in the last 60 days */
export const TRADING_DAYS = 60;

const MYT_MS = 8 * 3_600_000;
/** YYYY-MM-DD in Malaysian time */
export const mytDate = (at: Date) => new Date(at.getTime() + MYT_MS).toISOString().slice(0, 10);

type Row = Record<string, unknown>;
const num = (v: unknown) => Number(v ?? 0);

export async function forecasterReady(db: ForecastDb): Promise<boolean> {
  try {
    await db.$queryRaw`select 1 from forecast_run limit 1`;
    return true;
  } catch {
    return false;
  }
}

type OutletRef = ForecastOutlet;

/**
 * The last kept forecast for a day at a horizon. Horizon 1 is made at 5:00 AM
 * on the day itself, with yesterday as the last day of history; horizon 7 six
 * days before.
 */
async function runFor(db: ForecastDb, outletId: string, date: string, horizon: number) {
  const [run] = await db.$queryRaw<{ id: string }[]>`
    select id::text from forecast_run
    where outlet_id = ${outletId} and for_date = ${date}::date and horizon = ${horizon} and published
    order by made_at desc limit 1`;
  if (!run) return null;
  const lines = await db.$queryRaw<{ measure: string; point: unknown; low: unknown; high: unknown }[]>`
    select measure, point, low, high from forecast_line where run_id = ${run.id}::uuid and hour is null and dish is null`;
  return new Map(lines.map((l) => [l.measure, { point: num(l.point), low: l.low == null ? null : num(l.low), high: l.high == null ? null : num(l.high) }]));
}

/** Score every past day in the window that has a forecast and no score yet. */
async function scoreDays(db: ForecastDb, outletId: string, days: ForecastDay[], today: string): Promise<number> {
  let scored = 0;
  const recent = days.filter((d) => d.date < today && d.date >= addDaysIso(today, -DAYS_AHEAD) && !d.unusual);
  for (const day of recent) {
    for (const horizon of [1, DAYS_AHEAD]) {
      const lines = await runFor(db, outletId, day.date, horizon);
      if (!lines) continue;
      const history = days.filter((d) => d.date < day.date);
      for (const m of FORECAST_MEASURES) {
        const f = lines.get(m);
        if (!f) continue;
        const actual = valueOf(day, m);
        const n = await db.$executeRaw`
          insert into forecast_score (outlet_id, for_date, horizon, measure, actual, forecast, low, high, baseline, in_range)
          values (${outletId}, ${day.date}::date, ${horizon}, ${m}, ${actual}, ${f.point}, ${f.low}, ${f.high},
                  ${baselineFor(history, day.date, m)}, ${f.low != null && f.high != null && actual >= f.low && actual <= f.high})
          on conflict (outlet_id, for_date, horizon, measure) do nothing`;
        scored += n;
      }
    }
  }
  return scored;
}

/** Day-ahead misses (actual ÷ forecast) per measure, and the demand record, from the scores. */
async function record(db: ForecastDb, outletId: string, today: string) {
  const rows = await db.$queryRaw<{ measure: string; actual: unknown; forecast: unknown }[]>`
    select measure, actual, forecast from forecast_score
    where outlet_id = ${outletId} and horizon = 1 and for_date >= (${today}::date - ${MISS_WINDOW_DAYS}::int)
    order by for_date`;
  const misses: Record<ForecastMeasure, number[]> = { demand: [], seated: [], revenue: [] };
  for (const r of rows) if (num(r.forecast) > 0 && r.measure in misses) misses[r.measure as ForecastMeasure].push(num(r.actual) / num(r.forecast));
  const demand = rows.filter((r) => r.measure === "demand").map((r) => ({ actual: num(r.actual), forecast: num(r.forecast) }));
  return { misses, record: { wape: wape(demand.slice(-14)), n: demand.length } };
}

async function previousDemand(db: ForecastDb, outletId: string, date: string) {
  const [p] = await db.$queryRaw<{ point: unknown; made_at: Date; method_version: string | null }[]>`
    select l.point, r.made_at, r.method_version from forecast_run r join forecast_line l on l.run_id = r.id and l.measure = 'demand'
    where r.outlet_id = ${outletId} and r.for_date = ${date}::date and r.published
    order by r.made_at desc limit 1`;
  return p ? { date, demand: { point: num(p.point) }, madeAt: p.made_at, methodVersion: p.method_version } : null;
}

/**
 * Why a forecast may move a lot from the last published one: the history it
 * rests on changed (a person marked days unusual since, e.g. the trial runs
 * before opening on 26 Oct 2026), or the method did. Null when neither: then
 * a move over 30% is held for a person (the verifier).
 */
export function jumpReason(prev: { madeAt: Date; methodVersion: string | null } | null, unusualSetAt: Date[], engineVersion: string): string | null {
  if (!prev) return null;
  const marked = unusualSetAt.filter((t) => t.getTime() > prev.madeAt.getTime()).length;
  if (marked) return `${marked} ${marked === 1 ? "day was" : "days were"} marked unusual since the last forecast, so the history it rests on changed.`;
  if (prev.methodVersion && prev.methodVersion !== engineVersion) return `The method changed since the last forecast (${prev.methodVersion} → ${engineVersion}).`;
  return null;
}

async function saveRun(db: ForecastDb, outletId: string, f: DayForecast, issues: string[]): Promise<string> {
  const [run] = await db.$queryRaw<{ id: string }[]>`
    insert into forecast_run (outlet_id, for_date, horizon, method, method_version, confidence, issues, published, notes)
    values (${outletId}, ${f.date}::date, ${f.horizon}, ${f.method}, ${ENGINE_VERSION}, ${f.confidence},
            ${JSON.stringify(issues)}::jsonb, ${issues.length === 0}, ${JSON.stringify(f.notes)}::jsonb)
    returning id::text`;
  const lines: Prisma.Sql[] = [];
  const add = (measure: string, point: number, low: number | null, high: number | null, hour: number | null, dish: string | null) =>
    lines.push(Prisma.sql`(${run.id}::uuid, ${measure}, ${hour}, ${dish}, ${round2(point)}, ${low == null ? null : round2(low)}, ${high == null ? null : round2(high)})`);
  for (const m of FORECAST_MEASURES) add(m, f[m].point, f[m].low, f[m].high, null, null);
  f.hourlyDemand.forEach((v, h) => v > 0 && add("hourly_demand", v, null, null, h, null));
  f.hourlySeated.forEach((v, h) => v > 0 && add("hourly_seated", v, null, null, h, null));
  for (const [dish, v] of Object.entries(f.dishes)) add("dish", v, null, null, null, dish);
  await db.$executeRaw`insert into forecast_line (run_id, measure, hour, dish, point, low, high) values ${Prisma.join(lines)}`;
  return run.id;
}
const round2 = (x: number) => Math.round(x * 100) / 100;

/** A scorecard as the agent wrote it, kept with the run; a surface shows it once by its key. */
export type ForecastPost = { sourceKey: string; body: string; what: string; audience?: string };

export type OutletResult = {
  outlet: string; traded: boolean; scored: number; runs: { date: string; horizon: number; demand: number; issues: string[] }[];
  /** the morning scorecard (orders) and its net sales line, when yesterday can be scored */
  scorecard: ForecastPost | null; revenue: ForecastPost | null;
};

/** One outlet: score, forecast, write the scorecard. `dry` computes and returns without writing. */
export async function runOutlet(db: ForecastDb, src: ForecastSales, outlet: OutletRef, now: Date, dry = false): Promise<OutletResult> {
  const today = mytDate(now);
  const yesterday = addDaysIso(today, -1);
  const unusualRows = await db.$queryRaw<{ day: string; reason: string; set_at: Date | null }[]>`
    select to_char(day, 'YYYY-MM-DD') as day, reason, set_at from forecast_unusual_day where outlet_id = ${outlet.id}`;
  const unusualSetAt = unusualRows.flatMap((r) => (r.set_at ? [new Date(r.set_at)] : []));
  const unusual = Object.fromEntries(unusualRows.map((r) => [r.day, r.reason]));
  const from = addDaysIso(today, -HISTORY_DAYS);
  const lastAhead = addDaysIso(today, DAYS_AHEAD - 1);
  const [cal, weather] = await Promise.all([loadCalendar(db, from, lastAhead), rainByDay(outlet.lat, outlet.lng)]);
  const days = await loadForecastDays(src, outlet.id, from, yesterday, unusual, { ...cal, rainMm: weather.rainMm });
  // days before the outlet first traded carry no information
  const first = days.findIndex((d) => d.seated > 0);
  const history = first < 0 ? [] : days.slice(first);
  const traded = history.some((d) => d.seated > 0 && d.date >= addDaysIso(today, -TRADING_DAYS));
  if (!traded) return { outlet: outlet.name, traded, scored: 0, runs: [], scorecard: null, revenue: null };

  const scored = dry ? 0 : await scoreDays(db, outlet.id, history, today);
  const { misses, record: rec } = await record(db, outlet.id, today);
  // dishes off all of yesterday and still marked: forecast at zero
  const offDishes = history.length ? history[history.length - 1].offDishes ?? [] : [];

  const runs: OutletResult["runs"] = [];
  let todayForecast: DayForecast | null = null;
  for (let i = 0; i < DAYS_AHEAD; i++) {
    const date = addDaysIso(today, i);
    const context = {
      holiday: cal.holidays[date] ?? null, holidayElsewhere: cal.holidaysElsewhere[date] ?? null, schoolHoliday: cal.schoolHolidays[date] ?? null,
      payday: inPaydayWindow(date), rainMm: weather.rainMm[date] ?? null,
    };
    const f = forecastDay(history, date, { misses, record: rec, offDishes, context });
    if (f && weather.note) f.notes.push(weather.note);
    if (!f) continue;
    const prev = await previousDemand(db, outlet.id, date);
    const reason = jumpReason(prev, unusualSetAt, ENGINE_VERSION);
    const issues = verifyForecast(f, prev, reason);
    // a jump the verifier let through says why, on the forecast itself
    if (reason && prev && prev.demand.point > 0 && Math.abs(f.demand.point / prev.demand.point - 1) > 0.3) f.notes.push(`Moved ${Math.round((f.demand.point / prev.demand.point - 1) * 100)}% from the last forecast: ${reason}`);
    if (!dry) await saveRun(db, outlet.id, f, issues);
    runs.push({ date, horizon: f.horizon, demand: Math.round(f.demand.point), issues });
    if (i === 0 && !issues.length) todayForecast = f;
  }

  let scorecard: ForecastPost | null = null, revenue: ForecastPost | null = null;
  const y = history.find((d) => d.date === yesterday);
  if (y && !y.unusual) {
    const scoreOf = async (m: ForecastMeasure): Promise<ScoreLine | null> => {
      const [s] = await db.$queryRaw<Row[]>`
        select actual, forecast, low, high, baseline from forecast_score
        where outlet_id = ${outlet.id} and for_date = ${yesterday}::date and horizon = 1 and measure = ${m}`;
      return s ? { actual: num(s.actual), forecast: num(s.forecast), low: s.low == null ? null : num(s.low), high: s.high == null ? null : num(s.high), baseline: s.baseline == null ? null : num(s.baseline) } : null;
    };
    scorecard = {
      sourceKey: `forecaster:scorecard:${outlet.id}:${today}`, what: "my scorecard for yesterday and my number for today",
      body: ordersScorecard({
        yesterday, demand: await scoreOf("demand"), orders: y.seated, today, shadow: SHADOW,
        forecast: todayForecast ? { ...todayForecast.demand, confidence: todayForecast.confidence } : null,
        // what the calendar says about today (a holiday, payday, heavy rain), in one line
        context: todayForecast?.notes.find((n) => /: (effect not known yet|.* so far ran)/.test(n)) ?? null,
      }),
    };
    const money = revenueScorecard({
      yesterday, revenue: await scoreOf("revenue"), today,
      forecast: todayForecast ? { ...todayForecast.revenue, confidence: todayForecast.confidence } : null,
    });
    if (money) revenue = { sourceKey: `forecaster:revenue:${outlet.id}:${today}`, what: "how my net sales number did yesterday", body: money, audience: "finance:reports" };
  }
  return { outlet: outlet.name, traded, scored, runs, scorecard, revenue };
}

export async function runForecaster(db: ForecastDb, src: ForecastSales, now = new Date(), dry = false): Promise<{ ready: boolean; outlets: OutletResult[] }> {
  if (!(await forecasterReady(db))) return { ready: false, outlets: [] };
  const results: OutletResult[] = [];
  for (const o of await src.outlets()) {
    const r = await runOutlet(db, src, o, now, dry);
    if (r.traded) results.push(r);
  }
  return { ready: true, outlets: results };
}
