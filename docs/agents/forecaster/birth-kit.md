# Forecaster — birth kit (Celsius, 18 Dec 2026)

Ported from Gosamē's Forecaster (makan-minum/gosame `docs/agents/forecaster/birth-kit.md`,
approved there 25 Oct 2026) on Ammar's ask: "i need the agents from gosame (all
its functions) also in celsius". The arithmetic is the same file
(`packages/agents/src/forecaster/forecast.ts`); what changes is what it reads.

## 1 · Role charter

**Purpose.** One forecast of orders and net sales for every outlet, by day and
by hour, with a range, used by every agent that plans.

**Why.** Today each Celsius module guesses on its own:
- the labour gate and roster generator use `lib/hr/revenue-forecast.ts`
  (4 weeks per weekday, recency-weighted, holidays left out);
- ordering uses par levels and recent usage;
- cash flow has its own outlook.

None of them is scored. The Forecaster's numbers are scored every morning
against what happened and against the same day last week.

**Decision rights.**

| Decides alone | Recommends (a person decides) | Never decides |
|---|---|---|
| The forecast numbers and their range | A change of method, a new event to model | Orders, prep, rosters, prices, anything that commits money or people |
| Which days are marked unusual and left out of the averages (it logs why) | Correcting data it thinks is wrong | Changing a sales record |

**Accountable person:** Ammar.

## 2 · Jobs ledger

| # | Job | When | Acceptance criterion | Built |
|---|---|---|---|---|
| F1 | Orders and net sales forecast, next 7 days by hour, with a low–high range | daily, 5:00 AM | Over 14 days, daily orders ≤ 8% off and net sales ≤ 10% off; beats the same weekday last week; actuals inside the range ~80% of the time | Yes (18 Dec 2026) |
| F2 | Units per product, next 7 days | daily | Top 10 products ≤ 15% off over 14 days | Not yet: unified sales has no item lines |
| F3 | 13-week outlook by week | Mondays | The range holds the actual week ~80% of the time | Not yet |
| F4 | Morning scorecard: yesterday's forecast vs actual vs baseline | daily, 5:00 AM, with F1 | Every number ties to the records | Yes, kept with the run; shown in the morning brief once the Analyst is ported |
| F5 | Data health: missing days, odd hours, test sales | daily, before F1 | Every issue found is flagged before it reaches a forecast | Not yet |
| F6 | Unusual-day register (`forecast_unusual_day`) | on event | Every excluded day has a reason | Table only |

All start at L1 (shadow): nothing reads the numbers until they beat the
method each user has today.

## 3 · How it works at Celsius

- **Orders, not customers.** A coffee bar has no queue, so "demand" is orders
  (receipts): seated = orders, left = 0. The hour ceiling is the most orders an
  outlet has taken in that hour.
- **Net sales** = what customers paid, after discounts (`UnifiedSale.total`).
- **Sales come from unified sales** (`apps/backoffice/src/app/api/sales/_lib/unified-sales.ts`):
  StoreHub archive, native POS, pickup and QR orders, Grab. Office hands them in
  (`lib/agents/forecast-sales.ts`), since the agents package cannot reach them.
  Some sources have no receipt count (see unified-sales.ts); there an order is
  a sale line.
- **Calendar:** public holidays from `hr_public_holidays` (all treated as local);
  paydays (25th to the 1st); heavy rain from Open-Meteo using the outlet's
  latitude and longitude. No school holidays yet.
- **Range** from its own past misses; wide (±25%) until there are enough.
- **Verifier** (hard checks, code): no negatives, hours add up to the day,
  seated ≤ demand, low ≤ point ≤ high, a move over 30% from the last forecast
  for the same day needs a stated reason. A run that fails is kept, not published.

## 4 · Data contract

**Reads:** unified sales per outlet (120 days), `Outlet` (active, lat/lng),
`hr_public_holidays`, its own tables.
**Writes:** `forecast_run`, `forecast_line`, `forecast_score`
(migration `20261218_forecast`, applied only on Ammar's go).

## 5 · Path

| Step | Gate |
|---|---|
| L1 shadow | 2 weeks of scorecards; beats the baseline; ranges honest |
| L2 | The labour gate reads F1 instead of `revenue-forecast.ts` once F1 beats it on the labour gate's own measure, then ordering. If the Forecaster is paused, each falls back to its own method |
| L3 | As the charter's L3 conditions |
