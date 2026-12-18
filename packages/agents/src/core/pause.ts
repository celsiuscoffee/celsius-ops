// Pause an agent (charter § 2.7 and § 4.5: "fireable in minutes, proven";
// "pause / fire: one switch, the knowledge is kept"). The owners flip it in
// the backoffice /agents page; every job of a paused agent is skipped by the runtime and logged
// as held ("paused"), so a fire drill can prove the switch works: pause, see
// the held runs, resume. Kept in AppConfig "agents:paused"; the drills in
// "agents:drills". Nothing else about the agent changes: its playbook,
// lessons and levels stay.
import type { StoreDb } from "./store";

export const PAUSED_KEY = "agents:paused";
export const DRILLS_KEY = "agents:drills";

export type PauseEntry = { by: string; at: string; /** a fire drill, resumed by the same person */ drill?: boolean };
export type Paused = Record<string, PauseEntry>;
export type Drill = { agent: string; by: string; pausedAt: string; resumedAt: string; /** runs the runtime held while it was paused */ held: number; passed: boolean };

async function readConfig<T>(db: StoreDb, key: string, empty: T): Promise<T> {
  try {
    const rows = await db.$queryRaw<{ value: unknown }[]>`select value from "AppConfig" where key = ${key}`;
    return (rows[0]?.value as T) ?? empty;
  } catch {
    return empty;
  }
}

/** The agents paused now. A read that fails pauses nothing: the runtime never stops on its own config. */
export const pausedAgents = (db: StoreDb): Promise<Paused> => readConfig<Paused>(db, PAUSED_KEY, {});
export const fireDrills = (db: StoreDb): Promise<Drill[]> => readConfig<Drill[]>(db, DRILLS_KEY, []);

/** A drill passes when the runtime held at least one of the agent's runs while it was paused, and nothing of it ran. */
export function drillResult(runs: { status: string; note: string | null }[]): { held: number; passed: boolean } {
  const held = runs.filter((r) => r.status === "held" && r.note === "paused").length;
  const ran = runs.filter((r) => r.note !== "paused").length;
  return { held, passed: held > 0 && ran === 0 };
}
