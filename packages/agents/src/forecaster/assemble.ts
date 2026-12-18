// Turning the Forecaster's raw rows into whole days (pure, no database), so
// the offline replay (scripts/forecast-replay.ts) and production share it.
import { inPaydayWindow, type ForecastDay } from "./forecast";

export type SeatedRow = { day: string; hour: number; customers: number };
export type DayCount = { day: string; customers: number };
export type RevenueRow = { day: string; revenue: number };
export type DishRow = { day: string; dish: string; portions: number };
export type SoldOutRow = { dish: string; marked: string; cleared: string | null };

export type ForecastRows = { seated: SeatedRow[]; left: DayCount[]; revenue: RevenueRow[]; dishes: DishRow[]; soldOut: SoldOutRow[] };

/** The service day a dish must be off for, end to end, to count as off by decision. */
export const SERVICE_DAY = { open: "11:00", close: "22:00" };

/**
 * Whole days in [from, to] from the raw rows. A dish is off on a day when a
 * sold-out mark covers the whole service day (marked before opening, cleared
 * after close or never). `unusual` marks days the averages leave out, each
 * with its reason (e.g. early access). The calendar and the weather, when
 * known: holiday names and rain (mm) by date; the payday window is the date.
 */
export type DayExtras = { holidays?: Record<string, string>; holidaysElsewhere?: Record<string, string>; schoolHolidays?: Record<string, string>; rainMm?: Record<string, number> };

export function assembleDays(rows: ForecastRows, from: string, to: string, unusual: Record<string, string> = {}, extras: DayExtras = {}): ForecastDay[] {
  const days: ForecastDay[] = [];
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`); t += 86_400_000) {
    const date = new Date(t).toISOString().slice(0, 10);
    const hourly = new Array(24).fill(0);
    for (const r of rows.seated) if (r.day === date) hourly[r.hour] += Number(r.customers);
    const dishes: Record<string, number> = {};
    for (const r of rows.dishes) if (r.day === date) dishes[r.dish] = (dishes[r.dish] ?? 0) + Number(r.portions);
    const open = `${date}T${SERVICE_DAY.open}`;
    const close = `${date}T${SERVICE_DAY.close}`;
    const offDishes = [...new Set(rows.soldOut.filter((s) => s.marked <= open && (s.cleared == null || s.cleared >= close)).map((s) => s.dish))];
    days.push({
      date,
      seated: hourly.reduce((a, x) => a + x, 0),
      left: Number(rows.left.find((r) => r.day === date)?.customers ?? 0),
      revenue: Number(rows.revenue.find((r) => r.day === date)?.revenue ?? 0),
      hourly,
      dishes,
      offDishes,
      unusual: unusual[date] ?? null,
      holiday: extras.holidays?.[date] ?? null,
      holidayElsewhere: extras.holidaysElsewhere?.[date] ?? null,
      schoolHoliday: extras.schoolHolidays?.[date] ?? null,
      payday: inPaydayWindow(date),
      rainMm: extras.rainMm?.[date] ?? null,
    });
  }
  return days;
}
