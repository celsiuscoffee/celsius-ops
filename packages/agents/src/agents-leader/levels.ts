// Each job's level, kept by the Agents Leader (AppConfig "agents:levels"):
// set by the owners' approval of a promotion (AL4) or by an automatic
// demotion (AL3), with when and why. A job with no entry is at its agent's
// birth level.
import type { PrismaClient } from "@prisma/client";
import type { AgentLevel } from "../core/proposal";
import type { JobLevels } from "./scoreboard";

export const LEVELS_KEY = "agents:levels";

export async function readLevels(db: Pick<PrismaClient, "appConfig">): Promise<JobLevels> {
  const row = await db.appConfig.findUnique({ where: { key: LEVELS_KEY } }).catch(() => null);
  return (row?.value ?? {}) as JobLevels;
}

export async function setLevel(db: Pick<PrismaClient, "appConfig">, key: string, level: AgentLevel, why: string, at = new Date()): Promise<void> {
  const all = await readLevels(db);
  all[key] = { level, since: at.toISOString(), why };
  await db.appConfig.upsert({ where: { key: LEVELS_KEY }, create: { key: LEVELS_KEY, value: all }, update: { value: all } });
}
