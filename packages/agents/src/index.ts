// @celsius/agents — the shared agent substrate, usable from every app.
// Registry + kill switch + action ledger (substrate), the human-readable comms
// feed (messages), Telegram pulse + two-way channel (pulse, ask-owner), the
// daily digest (digest), and model pricing (pricing).
//
// Since 18 Dec 2026 it also carries Gosamē's agent model
// (docs/agents/agents-charter.md): named roles (roles), and the job runtime
// (core: trigger → worker → checker → proposals, a run log per run, pause and
// fire drills, the proposal and decision store).
//
// Server-only for the runtime and substrate: these modules use the
// service-role Supabase client, Prisma and env tokens. Import from server code
// (API routes, crons, server libs), never a client component; a client page
// may deep-import `@celsius/agents/src/roles` (pure data). Consumers may also
// deep-import a single module via `@celsius/agents/src/<name>`.

export * from "./substrate";
export * from "./pricing";
export * from "./messages";
export * from "./pulse";
export * from "./digest";
export * from "./ask-owner";
export * from "./core/proposal";
export * from "./core/store";
export * from "./core/run";
export * from "./core/pause";
export * from "./core/time";
export * from "./jobs";
export * from "./roles";
export * as agentsLeader from "./agents-leader";
export * as forecaster from "./forecaster";
