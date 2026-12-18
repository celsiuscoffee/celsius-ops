// Rain at an outlet by day (MYT), from Open-Meteo's free forecast API: the
// last 92 days as observed and the next 7 as forecast, in one call. Used by
// the Forecaster's heavy-rain effect (packages/shared/src/forecast.ts). Needs
// the outlet's latitude and longitude (Settings › Locations); without them, or
// if the service is down, it returns nothing and the forecast runs without
// the weather.
const ENDPOINT = "https://api.open-meteo.com/v1/forecast";

export async function rainByDay(lat: number | null, lng: number | null): Promise<{ rainMm: Record<string, number>; note: string | null }> {
  if (lat == null || lng == null) return { rainMm: {}, note: "No weather: the outlet has no location set." };
  const url = `${ENDPOINT}?latitude=${lat}&longitude=${lng}&daily=precipitation_sum&timezone=Asia%2FKuala_Lumpur&past_days=92&forecast_days=7`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(8_000), cache: "no-store" });
    if (!res.ok) return { rainMm: {}, note: `No weather: the service answered ${res.status}.` };
    const body = (await res.json()) as { daily?: { time?: string[]; precipitation_sum?: (number | null)[] } };
    const t = body.daily?.time ?? [];
    const p = body.daily?.precipitation_sum ?? [];
    const rainMm: Record<string, number> = {};
    t.forEach((d, i) => { if (typeof p[i] === "number") rainMm[d] = p[i] as number; });
    return { rainMm, note: null };
  } catch (e) {
    return { rainMm: {}, note: `No weather: ${e instanceof Error ? e.message : "the service did not answer"}.` };
  }
}
