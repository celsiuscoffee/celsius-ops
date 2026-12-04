// Performance allowance: the engine lives in packages/shared/src/hr/allowances.ts
// so Office and the staff app score it with ONE set of rules (owner, 4 Dec 2026).
// This file only binds Office's database clients and time helpers.
import { bindAllowanceEngine } from "@celsius/shared/src/hr/allowances";
import { hrSupabaseAdmin } from "./supabase";
import { prisma } from "@/lib/prisma";
import { computeLateMinutes, mytDateString } from "./hours";
import { getMYTToday } from "./constants";

bindAllowanceEngine({ supabase: hrSupabaseAdmin, prisma, computeLateMinutes, mytDateString, getMYTToday });

export * from "@celsius/shared/src/hr/allowances";
