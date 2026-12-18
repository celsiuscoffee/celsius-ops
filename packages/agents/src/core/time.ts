// Malaysian time for jobs (UTC+8, no daylight saving).
const MYT = 8 * 3_600_000;

/** The Malaysian date, "2026-10-26". */
export const mytDay = (d: Date | number = Date.now()) => new Date((typeof d === "number" ? d : d.getTime()) + MYT).toISOString().slice(0, 10);

/** The hour in Malaysia, 0 to 23. */
export const mytHour = (d: Date = new Date()) => new Date(d.getTime() + MYT).getUTCHours();

/** The Malaysian date `n` days from `ymd`. */
export const addDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Midnight at the start of a Malaysian date, as a Date. */
export const mytStart = (ymd: string) => new Date(`${ymd}T00:00:00+08:00`);

/** Monday 00:00 in Malaysia of the week before the one `now` is in, as UTC. */
export function lastWeekStart(now = new Date()): Date {
  const myt = new Date(now.getTime() + MYT);
  const daysSinceMonday = (myt.getUTCDay() + 6) % 7;
  const thisMonday = Date.UTC(myt.getUTCFullYear(), myt.getUTCMonth(), myt.getUTCDate() - daysSinceMonday) - MYT;
  return new Date(thisMonday - 7 * 86_400_000);
}

/** "2026-10-19", the Malaysian date of a week's Monday. */
export const weekKey = (start: Date) => new Date(start.getTime() + MYT).toISOString().slice(0, 10);
