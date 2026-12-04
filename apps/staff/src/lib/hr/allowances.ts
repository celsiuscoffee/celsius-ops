// Performance allowance: the engine lives in packages/shared/src/hr/allowances.ts
// so the staff app scores it exactly as Office does (owner, 4 Dec 2026). This
// file only binds the staff app's database clients and time helpers.
import { bindAllowanceEngine, computeAllowancesForUser } from "@celsius/shared/src/hr/allowances";
import { supabaseAdmin } from "../supabase";
import { prisma } from "../prisma";
import { computeLateMinutes, mytDateString } from "./hours";
import { getMYTToday } from "./constants";

bindAllowanceEngine({ supabase: supabaseAdmin, prisma, computeLateMinutes, mytDateString, getMYTToday });

export * from "@celsius/shared/src/hr/allowances";
/** The staff app's name for Office's computeAllowancesForUser. */
export const computeAllowances = computeAllowancesForUser;
