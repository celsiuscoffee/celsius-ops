// Every job each agent's birth kit names (docs/agents/<role>/birth-kit.md):
// its name, its ceiling, when it runs and its acceptance criterion, for
// the agents page's job descriptions and levels. Read from the kits on 30 Oct 2026; a
// kit change is copied here with it. The Agents Leader's own JOBS specs
// (./jobs.ts) win where both name a job.
import type { AgentLevel } from "../core/proposal";

export type KitJob = {
  name: string;
  ceiling: AgentLevel;
  /** when it runs, as the kit says it */
  when: string;
  /** what a delivery must meet to be accepted (charter § 2.2), or what it does where the kit says that instead */
  accept: string;
  /** the level the job starts at when its agent is born, where the kit sets one apart from the agent's birth level */
  start?: AgentLevel;
};

export const KIT_JOBS: Record<string, Record<string, KitJob>> = {
  "agents-leader": {
    AL1: { name: "Morning Brief", ceiling: "L3", when: "daily 6:00 AM", accept: "Every number ties to its record; sent once; each reader sees only what their access allows" },
    AL2: { name: "Scoreboard", ceiling: "L3", when: "daily", accept: "Every number reconciles to source records; an agent with nothing recorded says \"no record yet\", never a made-up number" },
    AL3: { name: "Demotion", ceiling: "L3", when: "on event", accept: "Within one run of the miss; the job drops one level and the owner is told why" },
    AL4: { name: "Fortnightly review", ceiling: "L2", when: "every other Monday, 12:01 AM (owner, 26 Oct); prepared silently at night, read in that morning's Morning Brief", accept: "Every born agent reviewed; every promotion meets its job's written window" },
    AL5: { name: "Corrections into lessons", ceiling: "L3", when: "daily", accept: "Every correction classified within a day; lessons cite their source" },
    AL6: { name: "Birth kits", ceiling: "L1", when: "on demand", accept: "The owner signs the kit; the replay sets the starting level, never a guess" },
    AL7: { name: "Job catalog", ceiling: "L3", when: "weekly", accept: "No recurring action in the logs without a job" },
    AL8: { name: "Cost vs value", ceiling: "L3", when: "monthly", accept: "Ties to the model bill" },
    AL9: { name: "Clone to a new outlet", ceiling: "L2", when: "per opening", accept: "The clone runs in shadow and matches the parent's accuracy before it acts" },
    AL10: { name: "Answer questions", ceiling: "L3", when: "on demand", accept: "Every number it gives comes from a record; it never changes data" },
    // AL11, the problem of the week talked through by the agents in Colony's room, was removed on 30 Nov 2026
    // (Ammar Roslizar: "yes okay" to removing Colony's staged conversation); its number is not reused
  },
  "analyst": {
    A1: { name: "Find and rank insights", ceiling: "L3", when: "daily 6:30 AM", accept: "Every number ties to the research. Everything shown passed every check and has at least one option that passed its own", start: "L1" },
    A2: { name: "Score its own insights", ceiling: "L3", when: "daily, with A1", accept: "Every insight with a value is written down the day it is first shown and scored the next morning, at 2 weeks and at 4 weeks, or skipped with the reason", start: "L2" },
    A3: { name: "Score every agent's claims", ceiling: "L3", when: "daily, with A1", accept: "Every claim made is in the ledger and scored at each stage, or skipped with the reason", start: "L2" },
    A4: { name: "Keep the shared scoring method", ceiling: "L2", when: "on change", accept: "A change is replayed on the ledger before it ships, and ships to one agent first; every change has the owners' go", start: "L2" },
  },
  "payables": {
    P1: { name: "Bills run", ceiling: "L3", when: "daily: the run from 9:30 AM, its score at 8:00 AM the next day", accept: "Paid on the due day, never early, never late; nothing paid twice or outside the run (L3 only under RM 3,000 when matched; L2 above)" },
    P2: { name: "Before-pay checks", ceiling: "L3", when: "on each bill and each file", accept: "No bill paid twice; no payment to bank details not checked by phone" },
    P3: { name: "Three-way match", ceiling: "L3", when: "on each bill", accept: "Bill, order and delivery agree; shorts claimed (L3 when exact; L2 on a mismatch)", start: "L0" },
    P4: { name: "Missing invoices", ceiling: "L3", when: "daily", accept: "Invoice in within 3 days; the Buyer asks the supplier" },
    P5: { name: "Price against agreed", ceiling: "L3", when: "on each bill", accept: "Every price off the agreed one flagged to the Buyer" },
    P6: { name: "Claims", ceiling: "L3", when: "on each short or wrong price", accept: "RM recovered", start: "L0" },
    P7: { name: "You're paid", ceiling: "L3", when: "on payment", accept: "The supplier told the same day" },
    P8: { name: "Supplier statements", ceiling: "L3", when: "monthly", accept: "Every difference explained" },
    P9: { name: "Regular bills", ceiling: "L3", when: "monthly", accept: "A missing bill or a changed amount flagged before its due day" },
    P10: { name: "Received, not billed", ceiling: "L3", when: "monthly", accept: "Ties to the deliveries received", start: "L0" },
  },
  "buyer": {
    B1: { name: "Draft orders", ceiling: "L3", when: "daily 5:30 AM, in the Morning Brief, before the 11:00 AM cut-offs", accept: "No stock-out and no overstock past shelf life; meets each supplier's minimum; lands before the supplier's cut-off" },
    B2: { name: "Send the order", ceiling: "L3", when: "when Ariff approves it, before the supplier's 11:00 AM or 3:00 PM cut-off", accept: "The supplier confirms it (an order sent is not an order accepted)" },
    B3: { name: "Read supplier replies", ceiling: "L3", when: "on each message", accept: "Every reply is classified, and changes are applied correctly" },
    B4: { name: "Chase", ceiling: "L3", when: "5:00 PM for that day's orders; weekly for anything past its date", accept: "Every PO confirmed the evening it was sent; anything overdue is chased or re-sourced" },
    B5: { name: "Price watch", ceiling: "L3", when: "weekly; the A2 backup quote daily with B1", accept: "The RM saving is still real 4 weeks later; every supplier that raised an item more than 10% twice in 3 months has a quote request drafted to its backup, or a card saying it has none" },
    B6: { name: "Terms request", ceiling: "L2", when: "quarterly", accept: "A draft request is ready for a person to send" },
    B7: { name: "Onboard a new supplier", ceiling: "L2", when: "on event", accept: "Every field verified; bank details entered by a person" },
    B8: { name: "Supplier scorecard", ceiling: "L3", when: "monthly", accept: "Ties to receipts" },
    B10: { name: "Order supplies", ceiling: "L3", when: "with B1", accept: "No supply runs out; orders in full cartons or the supplier's minimum, covering the lead time plus 1 to 2 weeks (they do not spoil)" },
    B9: { name: "Second source", ceiling: "L3", when: "quarterly", accept: "At least 2 approved suppliers per critical item" },
  },
  "forecaster": {
    F1: { name: "Demand forecast, 7 days by hour", ceiling: "L3", when: "daily by 5:00 AM (ready for the 6:00 AM brief and the orders); re-forecast at 3:00 PM for dinner", accept: "Over a rolling 14 days, how far off on daily customers ≤ 8% and on daily revenue ≤ 10% (starting targets). Beats the same-weekday-last-week baseline. Actuals land inside the range ~80% of the time" },
    F2: { name: "Portions per dish, 7 days", ceiling: "L3", when: "daily by 5:00 AM", accept: "Top 8 dishes ≤ 15% off per day over 14 days. Beats baseline" },
    F3: { name: "13-week outlook", ceiling: "L3", when: "Mondays", accept: "The range holds the actual week ~80% of the time" },
    F4: { name: "Morning scorecard", ceiling: "L3", when: "daily at 5:00 AM, posted in Colony (and in the 6:00 AM brief once it exists)", accept: "Every miss has a cause or says \"unknown\". The numbers tie to the records" },
    F5: { name: "Data health", ceiling: "L3", when: "daily, before F1", accept: "Every issue found is flagged before it reaches a forecast" },
    F6: { name: "Unusual-day register", ceiling: "L3", when: "on event", accept: "Every excluded day has a reason. An event's effect is \"unknown\" until our own data shows it" },
  },

  "kitchen-planner": {
    K1: { name: "Plan each central kitchen run", ceiling: "L3", when: "an hour before each set run", accept: "The outlet has no stock-out before the next run and no lot expires on its shelf" },
    K2: { name: "Central kitchen make list", ceiling: "L3", when: "daily, before the central kitchen's shift", accept: "Ready before the run; nothing made that expires before it is sent" },
    K3: { name: "Outlet prep list", ceiling: "L3", when: "daily, before opening", accept: "Prepped matches the day's use ±10%; nothing prepped is binned as made too much" },
    K4: { name: "Yield against recipe", ceiling: "L3", when: "per batch", accept: "A drift over 5% is flagged the same day" },
    K5: { name: "Monthly central kitchen charges", ceiling: "L2", when: "monthly", accept: "Ties to what was sent and arrived" },
    K6: { name: "Ticket times", ceiling: "L3", when: "daily", accept: "A named cause for each slow day" },
  },
  "reputation": {
    R1: { name: "Reply to 4–5 star reviews", ceiling: "L2", when: "daily", accept: "Every one has an on-voice reply within 24 h, each naming something the guest said, no two near-alike, passing every § 4 check" },
    R2: { name: "Reply to 1–3 star reviews", ceiling: "L2", when: "on each review", accept: "Drafted within 2 h, posted within 24 h; risk reviews never drafted, sent to an owner the same hour" },
    R3: { name: "Review velocity", ceiling: "L3", when: "daily", accept: "New reviews a day at or above the pace target (§ 12 q4), judged on the 7-day average so one quiet day does not count as a miss; every step of the ask measured, per shift" },
    R4: { name: "Search position and profile strength", ceiling: "L3", when: "weekly, Monday", accept: "Rank per tracked search across the area, with its trend; profile strength scored against § 3's checklist" },
    R5: { name: "Google profile upkeep", ceiling: "L2", when: "weekly, and on any change (holiday hours, a new dish)", accept: "Profile complete against § 3; hours always right; changes drafted, a person applies them" },
    R7: { name: "Social listening", ceiling: "L3", when: "daily scan; within the hour for a post spreading fast", accept: "Every mention found is tagged good, mixed or bad with its topic and reach. A bad post gaining views fast reaches an owner the same hour. Complaints go to Customer care and topics join R6" },
    R8: { name: "Answer customers on our social", ceiling: "L2", when: "on each comment or message; checked hourly in opening hours", accept: "Drafted within 2 h, answered within a day, passing every § 4 check; a complaint moves to private and is handed to Customer care; risk words never drafted, sent to an owner the same hour" },
    R6: { name: "What customers talk about", ceiling: "L3", when: "weekly, Monday", accept: "Every topic raised by 3 or more guests in a week, on any channel, has an owning team and a fix to try. The next week says whether it moved" },
  },
  "stock-controller": {
    S1: { name: "Count list", ceiling: "L3", when: "daily, before close", accept: "Every item that decides tomorrow's order was counted within its rhythm; the list is assigned to a named person" },
    S2: { name: "Explain count gaps", ceiling: "L3", when: "per count", accept: "A reason is suggested for each gap; a manager accepts it" },
    S3: { name: "Food cost", ceiling: "L3", when: "weekly (Monday), and in the Morning Brief daily", accept: "Food cost at or under 30% of sales (owner, 26 Oct 2026); the gap between what the recipes say and what was used within 1.5% of food sales, or explained item by item" },
    S4: { name: "Waste review", ceiling: "L3", when: "weekly", accept: "Each top-5 item has a cause and an action someone agreed" },
    S5: { name: "Expiry watch", ceiling: "L3", when: "daily, 9:00 AM and before the evening rush", accept: "Nothing is binned for expiry that was on the list in time" },
    S6: { name: "Reserve levels", ceiling: "L3", when: "weekly (Monday)", accept: "Enough for the forecast plus the delivery time, within shelf life; no item runs out twice in a month" },
    S7: { name: "Move stock", ceiling: "L3", when: "on event", accept: "Transfer drafted, sent and received" },
    S9: { name: "Supplies (non-food)", ceiling: "L3", when: "weekly, with S3", accept: "Every supply item has a use a day the Buyer can order from; supplies cost per week and as % of sales, with the top items" },
    S8: { name: "Sold-out watch", ceiling: "L3", when: "live (POS)", accept: "Sold out before the last piece is promised" },
  },
  "talent": {
    T1: { name: "Score check", ceiling: "L2", when: "daily 7 AM, on each month a lead has scored", accept: "Every score the records contradict is on the card with its evidence before the month is approved; Talent changes no score" },
    T2: { name: "Allowance working", ceiling: "L2", when: "daily 7 AM, the month to date; last month in full on the 1st to the 3rd", accept: "Speed, taste, hospitality RM 40 each; checklists and standards RM 80 (records half, the lead's checks half); minus misses; ties to the month's records; every miss opens to its proof; an absence counts only once the lead has confirmed it; never below RM 0, never touches basic pay" },
    T3: { name: "Awards", ceiling: "L2", when: "every 2 weeks", accept: "Every winner meets the rules; every vote guard applied; the working shown to the manager" },
    T4: { name: "Skills matrix and station certification", ceiling: "L3", when: "weekly", accept: "Nobody below L2 alone on a station; every person has a next level with a date (L0 Learning, L1 Trainee, L2 Solo, L3 Specialist; trainers kept outside the matrix)" },
    T5: { name: "Probation", ceiling: "L1", when: "daily: a review on day 14 and every 30 days after joining; the decision pack 30 days before each end date", accept: "Every review drafted on its day; every probation has its pack 30 days before it ends, and a person's decision before it ends" },
    T6: { name: "Onboarding and the first 90 days", ceiling: "L3", when: "per hire", accept: "Every pre-day-1 item done before day 1; every check-in held or rescheduled" },
    T7: { name: "Headcount and hiring", ceiling: "L2", when: "monthly plan; hiring on demand", accept: "Open roles match the gaps; a shortlist within 48 h; the day-1 show rate" },
    T8: { name: "Who might leave", ceiling: "L3", when: "monthly, and at day 30, 60 and 90", accept: "Each risk has an action and a person to do it" },
    T9: { name: "Exit", ceiling: "L3", when: "on event", accept: "Access off within 24 h; reason, assets and final pay recorded", start: "L3" },
    T10: { name: "Discipline drafts", ceiling: "L1", when: "on event", accept: "Every draft cites its records and the step of the process; a person decides" },
  },
  "roster": {
    W1: { name: "Draft the roster", ceiling: "L2", when: "Monday 7 AM, a week before each two-week cycle (D − 7), after the Sunday 11:59 PM cut-off", accept: "Drafts both weeks from the roster framework with shifts, stations by time of day, breaks with relief and the day's leads and spare; checked against the chart every 15 minutes, the budget and the rules before anyone sees it; every problem flagged with its fix and cost. L2 after 4 drafts in a row (8 weeks) with no material correction (framework D3)" },
    W2: { name: "Live staffing", ceiling: "L2", when: "every hour 11 AM-9 PM", accept: "Customers now, the queue and who is on, against the next hour: an early finish offered (only with no queue), or people rostered later asked to come early." },
    W3: { name: "Clock-outs", ceiling: "L3", when: "every 15 min; digest 7 AM", accept: "Closes a missed clock-out at the rostered end with no overtime; the digest names repeats." },
    W4: { name: "Overtime", ceiling: "L2", when: "10 AM", accept: "A request per day of overtime with its clock times; the card with what waits." },
    W5: { name: "Late and missing, yesterday", ceiling: "L2", when: "7 AM", accept: "Yesterday's lateness and misses with evidence; never-clocked people kept apart; 3 days missed in a row named with s.15(2), as a flag." },
    W6: { name: "Leave and swaps", ceiling: "L2", when: "hourly 8 AM-10 PM", accept: "Advice on each leave request and each swap against § 3." },
    W7: { name: "Seasons", ceiling: "L2", when: "9 AM", accept: "21 days before a public holiday, Ramadan and festive peaks: the plan." },
    W8: { name: "Monthly reset", ceiling: "L1", when: "the first Monday of a month, 9 AM", accept: "The month's sales from the last 28 days; last month's absence and OT per budget against the budgets; budgets proposed from what was used; a hire suggested when OT and part-timers ran over a full-timer's week for 8 weeks; flexible hours cut first when sales fall. The owners approve (framework D2, A6)" },
    W10: { name: "Weekly scorecard", ceiling: "L3", when: "Mondays, 8 AM", accept: "Last week's roster as worked against the clock: labour % of sales, hours, OT by how it was asked for, late from 1 minute, rule breaks, stations short, fairness, how early it went out, the manager's changes (framework A8, D5)", start: "L3" },
    W9: { name: "Late or missing, now", ceiling: "L2", when: "every 10 minutes, 8 AM-10 PM", accept: "Someone who normally clocks in has not, past 5 minutes: late; past 30: missing. If the team holds without them, it says so." },
  },
};

/** A job as its agent's kit describes it, if the kit names it. */
export const kitJob = (agent: string, job: string): KitJob | undefined => KIT_JOBS[agent]?.[job];
