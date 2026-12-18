# Celsius job catalog (draft, 18 Dec 2026)

Every Celsius role, the automations it takes over today, and its jobs. Role
names follow Gosamē's catalog so both companies speak the same language. The
code copy of this list is `packages/agents/src/roles.ts`; a test there checks
that every automation seeded into `agent_registry` belongs to exactly one role.

**Grouping changes nothing.** Each automation keeps running exactly as it does
today, behind its own off/shadow/armed switch on /agents, until its job is
moved onto the runtime when the role is born (plan phase 2 onwards). Job ids
below are proposed; a role's birth kit fixes them.

Levels: L0 human-led, L1 assisted, L2 supervised, L3 autonomous (charter § 3).

## 0. Agents Leader
The agents' manager. Writes birth kits, runs fortnightly reviews, recommends promotions, applies demotions, turns corrections into lessons, keeps this catalog complete.
Born 18 Dec 2026 (ported from Gosamē, `packages/agents/src/agents-leader/`).
- AL2 Scoreboard, daily 5:00 AM, with AL3 demotions applied in the same run. Ceiling L3.
- AL4 Promotions it makes itself, daily 6:00 AM, and the fortnightly review every other Monday. Ceiling L2.
- AL5 Corrections into lessons, daily 4:00 AM; a kept lesson is added to every proposal of its job. Ceiling L3.
- Later, with the roles they need: AL1 Morning Brief (with the Analyst), the Buyer grouping and Roster asks.
- Its cards are answered on /agents › Waiting on you.

## 0b. Forecaster (demand)
One forecast of each outlet's orders and net sales, by day and hour, with a range, scored every morning. Born 18 Dec 2026 at L1 (shadow), ported from Gosamē (`packages/agents/src/forecaster/`, birth kit `docs/agents/forecaster/birth-kit.md`). Takes over no automation yet; the labour gate's `revenue-forecast.ts` moves to it once F1 beats it.
- F1 Orders and net sales, next 7 days by hour, daily 5:00 AM. Ceiling L3.
- F4 Morning scorecard (yesterday vs forecast vs same day last week), in the same run. Ceiling L3.
- F2 per product, F3 13-week outlook, F5 data health: not built yet.

## 1. Buyer (procurement)
| Job | Today | Ceiling |
|---|---|---|
| B1 Draft supplier orders from stock, use and delivery days | procurement loop (`/api/cron/procurement-loop`, not in the registry) | L1 (money) |
| B2 Supplier chat on WhatsApp | `procurement_supplier_chat` | L2 |
| B3 Check each decision before it goes out | `procurement_verifier` | L3 (it is a checker) |
| B4 Match proof of payment to orders | `procurement_pop_verifier` | L2 |
| B5 Chase missing invoices and receivings | request-invoices, request-receivings crons | L2 |

## 2. Stock controller (inventory and food cost)
| Job | Today | Ceiling |
|---|---|---|
| SC1 Count gaps: why a count differs from the books, with RM | stock count review (see PR #1297, Conezion controls) | L2 |
| SC2 Par levels | `par_levels_recalc` | L3 |
| SC3 Consumption from sales and recipes | `consumption_engine` | L3 |
| SC4 Approve clean counts | `stock_count_auto_approve` | L2 |
| SC5 Weekly food cost and waste | new | L2 |

## 3. Roster (scheduling and time)
| Job | Today | Ceiling |
|---|---|---|
| R1 Draft the roster against forecast and labour budget | `hr_schedule_generator` | L2 |
| R2 Close forgotten clock-outs | `hr_attendance_auto_close` | L3 |
| R3 Monday labour against plan | `labour_variance` | L3 |
| R4 Overtime requests from attendance | overtime-requests sync | L2 |

## 4. Talent (staff records and compliance)
| Job | Today | Ceiling |
|---|---|---|
| T1 Deactivate leavers on their last day | `hr_deactivate_resigned` | L2 |
| T2 Certificates and permits before they expire | cert-expiry and HR compliance reminders | L2 |
| T3 Answer HR questions from staff | `hr_ops_agent` | L2 |

## 5. Controller (the books)
| Job | Today | Ceiling |
|---|---|---|
| C1 Daily POS journals | `finance_eod` | L3 |
| C2 Post to the ledger | `finance_gl_post` | L3 |
| C3 Month-end close prep | finance-close-prep cron | L2 |
| C4 Data freshness across every source | `finance_warehouse` | L3 |

## 6. Payables (supplier bills)
| Job | Today | Ceiling |
|---|---|---|
| P1 Read invoices and match to orders and deliveries | `finance_ap_agent` | L2 |
| P2 Clear matched invoices | `finance_ap_match_apply` | L2 |
| P3 Line up what to pay | new | L1 until the owner sets a payment limit |

## 7. Reputation (reviews and search)
| Job | Today | Ceiling |
|---|---|---|
| RP1 Reply to good reviews | `reviews_auto_reply` | L2 (published) |
| RP2 Draft replies to bad reviews | `reviews_negative_drafts` | L1 |
| RP3 Rank and search position | `reviews_daily_snapshot`, geogrid scans | L3 |

## 8. Growth (loyalty and marketing)
| Job | Today | Ceiling |
|---|---|---|
| G1 Lifecycle SMS loops | `sms_lifecycle_loops`, `round_gap_loop`, `campaigns_auto` | L2 (sent to customers) |
| G2 Order-app loyalty pushes | `order_loyalty_pushes` | L2 |
| G3 Weekly marketing brief | `friday_marketing_loop`, `marketing_strategist` | L1 |
| G4 Loyalty pool tuning | `loyalty_pool_tuner` | L2 |
| G5 POS posters and upsell pairings | `pos_poster_autopilot`, `pos_pairing_tuner` | L2 |
| G6 Ads and Grab campaigns | ads optimizer, Grab campaigns sync | L1 (spend) |

## 9. Ops coach (the area manager)
| Job | Today | Ceiling |
|---|---|---|
| O1 Nudges on checklists, clock-ins, counts, reviews | `ops_nudges` | L2 |
| O2 KPI pager | `ops_pulse` | L3 |
| O3 Weekly 4DX scoreboard | `ops_scoreboard` | L3 |
| O4 Ops intelligence | `ops_intelligence` | L2 |

## 10. Analyst (insights)
| Job | Today | Ceiling |
|---|---|---|
| A1 Morning brief at 6 AM, replacing the Telegram pages | `celsius_overview` | L3 |
| A2 Answer questions about the numbers | data analyst, intelligence briefing | L2 |

## Not born at Celsius yet
Kitchen planner, Menu engineer, Food safety and quality, Facilities
and devices, Payroll, Customer care, Treasurer, Tax, Expansion, Legal and
compliance. Each is born only when a job proves out and the owner agrees.
