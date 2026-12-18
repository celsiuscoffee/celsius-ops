// The Forecaster's reads at Celsius (docs/agents/forecaster/birth-kit.md
// § Data contract). Gosamē reads its own floor tables; Celsius sales come
// from several tills and apps (StoreHub archive, the native POS, pickup and
// QR orders, Grab), which Office already joins in one place
// (apps/backoffice/src/app/api/sales/_lib/unified-sales.ts). So the sales are
// handed in by the caller as a ForecastSales, and this file only turns them
// into whole days. Holidays come from hr_public_holidays, the table HR pay
// already uses.
import type { PrismaClient } from "@prisma/client";
import type { ForecastDay } from "./forecast";
import { assembleDays, type DayExtras, type RevenueRow, type SeatedRow } from "./assemble";

export type ForecastDb = Pick<PrismaClient, "$queryRaw" | "$queryRawUnsafe" | "$executeRaw">;

/** One sale as the sales source gives it: when (ISO, UTC), what was paid (RM), and how many orders it counts as. */
export type SaleEvent = { ts: string; total: number; units: number };

/** An outlet the Forecaster may forecast, with what the sales source needs to read it. */
export type ForecastOutlet = { id: string; name: string; state: string | null; lat: number | null; lng: number | null };

/** The sales of one outlet between two instants. Provided by Office (unified sales). */
export type ForecastSales = {
  outlets: () => Promise<ForecastOutlet[]>;
  sales: (outletId: string, from: Date, to: Date) => Promise<SaleEvent[]>;
};

const MYT_MS = 8 * 3_600_000;

/** Orders per day and hour, and net sales per day, in Malaysian time. Pure. */
export function salesRows(sales: SaleEvent[]): { seated: SeatedRow[]; revenue: RevenueRow[] } {
  const byHour = new Map<string, number>();
  const byDay = new Map<string, number>();
  for (const s of sales) {
    const t = Date.parse(s.ts);
    if (!Number.isFinite(t)) continue;
    const myt = new Date(t + MYT_MS).toISOString();
    const day = myt.slice(0, 10);
    const hour = Number(myt.slice(11, 13));
    byHour.set(`${day}|${hour}`, (byHour.get(`${day}|${hour}`) ?? 0) + Number(s.units ?? 0));
    byDay.set(day, (byDay.get(day) ?? 0) + Number(s.total ?? 0));
  }
  return {
    seated: [...byHour].map(([k, customers]) => ({ day: k.slice(0, 10), hour: Number(k.slice(11)), customers })),
    revenue: [...byDay].map(([day, revenue]) => ({ day, revenue })),
  };
}

/** Public holidays by day (every holiday in hr_public_holidays counts where Celsius trades). */
export type CalendarDays = { holidays: Record<string, string>; holidaysElsewhere: Record<string, string>; schoolHolidays: Record<string, string> };

export async function loadCalendar(db: ForecastDb, from: string, to: string): Promise<CalendarDays> {
  const rows = await db.$queryRawUnsafe<{ day: string; name: string }[]>(
    `select to_char(date, 'YYYY-MM-DD') as day, string_agg(name, ' / ' order by name) as name
     from hr_public_holidays where date between $1::date and $2::date group by 1`, from, to,
  ).catch(() => []);
  return { holidays: Object.fromEntries(rows.map((r) => [r.day, r.name])), holidaysElsewhere: {}, schoolHolidays: {} };
}

/** Read and assemble [from, to] (YYYY-MM-DD, MYT) for one outlet. */
export async function loadForecastDays(src: ForecastSales, outletId: string, from: string, to: string, unusual: Record<string, string> = {}, extras: DayExtras = {}): Promise<ForecastDay[]> {
  const start = new Date(Date.parse(`${from}T00:00:00Z`) - MYT_MS);
  const end = new Date(Date.parse(`${to}T00:00:00Z`) - MYT_MS + 86_400_000 - 1);
  const { seated, revenue } = salesRows(await src.sales(outletId, start, end));
  return assembleDays({ seated, left: [], revenue, dishes: [], soldOut: [] }, from, to, unusual, extras);
}
