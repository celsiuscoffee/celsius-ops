# Celsius agents charter (draft, 18 Dec 2026, for the owner's approval)

The one page every Celsius agent, and every build, is checked against. Ported
from Gosamē's charter (makan-minum/gosame `docs/agents/agents-charter.md`,
approved there 25 Oct 2026) on Ammar's ask, 18 Dec 2026: "we need agents like
gosame here". Celsius and Gosamē are separate companies: this page and the
code it governs share ideas with Gosamē, never data, databases or secrets.

Files:
- `agents-charter.md`: this page, covering why and the rules.
- `job-catalog.md`: every Celsius role, the automations it takes over, and its jobs.
- `<role>/birth-kit.md`: one per role, written before it is born.
- Code: `packages/agents` (`@celsius/agents`): `src/roles.ts` is the role list,
  `src/core/` is the runtime, `src/jobs.ts` the jobs the runner runs.

## 1 · North star

Every recurring, verifiable piece of work at Celsius runs on agents. They are
hired like employees, managed by exception, and can be paused in minutes.
Their knowledge is a company asset that clones to every new outlet.

**In practice: Celsius runs more outlets without growing HQ.**

**The metric is autonomy %:** the share of work items done at L2 or L3,
weighted by volume, counted only where outcome quality holds.

## 2 · Principles

1. **Jobs, not titles.** A role holds several jobs. Levels, trust and measurement attach to each job.
2. **Only verifiable work is hired for.** A job needs a written acceptance criterion.
3. **Worker, then checker.** Every job at L2 or L3 has a checker independent of the worker: its own hard checks, run by the runtime, that the worker cannot override. A proposal it fails is held for a person.
4. **Autonomy never outruns quality.** A job is not promoted while its outcome metric is below target.
5. **Every agent is born senior.** It arrives with the best known practice for its job and checks it against Celsius data on day one.
6. **Trust is held per outlet.** A new outlet inherits the playbook but starts each job at L1.
7. **Pausable in minutes, proven.** One switch pauses a role; a fire drill proves the switch before any job reaches L3.
8. **Staff are part of the system.** Every job names who does it today and what they are told before the agent starts.
9. **Built when jobs prove out.** Roles are born one at a time, from the catalog, never from an org chart.
10. **Economics gates every hire.** Cost per job (model plus build) stays below the value of the hours it returns.

## 3 · The four levels

| Level | Name | Drives | Decides | Reviews |
|---|---|---|---|---|
| L0 | Human-led (manual) | Person; an agent may help when asked | Person | Person |
| L1 | Assisted (in-loop) | Agent drafts on a schedule, or a person asks | Person, every item | Every item |
| L2 | Supervised (on-loop) | Agent, behind its checker | Person, exceptions only | Exceptions only |
| L3 | Autonomous (off-loop) | Agent, checker-gated | Checker; person on anomaly | Digest and sampled audit |

**What decides the level is who reviews, not who triggers.**

- **L1:** the agent produces the job's output and at least one accepted delivery is logged.
- **L2:** a named trigger, a checker that gates every write, a queue of exceptions only, a log per run (`agent_run`), cost and volume caps, and a falling human-touch rate.
- **L3:** N clean runs in a row (no material corrections), a human-touch rate near zero, recurring exceptions turned into rules, a fire drill passed, a digest.

**Ceilings.** Every job has a ceiling set by how reversible and costly a mistake is:
- Money out stays at L1 until the owner sets a payment limit.
- Payroll, people decisions (hiring, warnings, leaving) and legal submissions stay at L2 or below.
- Anything published or sent to customers (review replies, SMS, push, ads) stays at L2 or below.

**Promotion and demotion** (as at Gosamē; Ammar, 18 Dec 2026: "i need the agents
from gosame (all its functions)"). The Agents Leader promotes on its own each
morning once every written condition of a job's next level holds, and puts a
card on the agents page with Keep and Undo. Its own jobs and money jobs it only
recommends; the owner approves. A level a person sets stands 14 days before the
Agents Leader moves it again. Demotion is automatic: a material failure or a
checker miss drops the job one level at once.

**Cards nobody answers** close as declined six hours after their deadline
(`expireProposals`): nothing an agent proposes goes ahead because nobody answered.

## 4 · How a role is born, reviewed and paused

1. **Design.** The birth kit: its jobs, acceptance criteria, ceilings, playbook and checker. The owner signs off.
2. **Birth.** A data interview: what each job needs, what the system holds, what is missing. A job starts at L2 when its checker exists and nothing structural is missing, otherwise at L1. The automations it takes over (`agent_registry` rows) move onto the runtime one job at a time; each keeps its own off/shadow/armed switch until its job has moved.
3. **Train.** Runs in shadow next to whoever does the job today. Corrections become lessons. A job that still needs per-item correction after 8 weeks goes back to design.
4. **Review.** Every 2 weeks, by the Agents Leader: outcome, human-touch rate, cost, lessons. Result: promote, hold, demote or fire.
5. **Pause / fire.** One switch (`AppConfig` `agents:paused`). The knowledge is kept.

## 5 · The record every job leaves

- `agent_run`: one row per run, with items, exceptions, cost and the checks that held it.
- `agent_proposal`: what the job proposed, as every surface shows it (Inbox, Staff, WhatsApp). Surfaces render proposals and send back decisions; no planning logic lives in an app.
- `agent_decision`: what a person did with it, with the diff. That diff is the "material correction" the levels read.

## 6 · Talking to people

- Agents post what a good teammate would say, not everything they do: a hand-off, something unusual, a decision a person must make, a result worth knowing.
- Every number comes from a record, and every comparison names its baseline.
- Recognition goes to people: when the data says a team did well, the agent names them.
- One morning brief for the people starting their day replaces the scattered Telegram pages.
- Customer-facing agents speak as the Celsius team, never claim to be a person, and hand complaints and anything emotional to a person.

## 7 · Kill criteria (for the method)

1. A job still needs per-item correction after 8 weeks: back to design.
2. Two roles fail for the same structural reason (no checker possible, data unreachable, staff resistance): stop building until the method is fixed.
3. A role costs more than 3 months of the human cost it replaces without reaching L2: fire it and write down why.

## Open for the owner

- Approve this charter, or say what differs for Celsius.
