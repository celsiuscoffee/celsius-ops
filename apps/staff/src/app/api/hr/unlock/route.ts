import { NextRequest, NextResponse } from "next/server";
import { clearSession, getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { verifyPin, verifyPassword } from "@celsius/auth";
import { checkRateLimit } from "@/lib/rate-limit";
import { UNLOCK_LIMITS, confirmWith, unlockKeys, type UnlockResult, type UnlockStatus } from "@/lib/private-unlock";
import { grantPrivateUnlock, needsPrivateUnlock, privateUnlockedUntil } from "@/lib/private-unlock.server";

export const dynamic = "force-dynamic";

// "Confirm it is you" for personal details and payslips (lib/private-unlock.ts).
//   GET   whether this sign-in needs it, whether they are open on this phone,
//         until when, and what to confirm with
//   POST  { pin } (or { password } for someone with no PIN): open them for 10 minutes
// Wrong answers are 403, never 401, which the app reads as "signed out"
// (lib/session-expiry.ts). Nothing typed here is logged.

const NO_STORE = { "Cache-Control": "private, no-store" };

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const needed = needsPrivateUnlock(session);
  const [until, me] = await Promise.all([
    needed ? privateUnlockedUntil(session.id) : null,
    needed ? prisma.user.findUnique({ where: { id: session.id }, select: { pin: true, passwordHash: true } }) : null,
  ]);
  const body: UnlockStatus = {
    needed,
    unlocked: !needed || !!until,
    until: until?.toISOString() ?? null,
    confirmWith: needed ? confirmWith(me) : null,
  };
  return NextResponse.json(body, { headers: NO_STORE });
}

const reply = (body: UnlockResult, status = 200) => NextResponse.json(body, { status, headers: NO_STORE });

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const keys = unlockKeys(session.id);
  const L = UNLOCK_LIMITS;
  // every try counts towards the minute; only wrong ones towards the day
  const minute = await checkRateLimit(keys.perMinute, L.perMinute.max, L.perMinute.windowMs);
  if (minute.limited) return reply({ error: "Too many tries. Wait a minute, then try again." }, 429);

  const body = (await req.json().catch(() => ({}))) as { pin?: unknown; password?: unknown };
  const me = await prisma.user.findUnique({ where: { id: session.id }, select: { pin: true, passwordHash: true, status: true } });
  if (!me || me.status !== "ACTIVE") {
    await clearSession();
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const method = confirmWith(me);
  if (!method) return reply({ error: "You have no PIN yet. Ask your manager to set one.", noPin: true }, 403);

  let ok = false;
  if (method === "pin") {
    const pin = typeof body.pin === "string" ? body.pin.trim() : "";
    ok = /^\d{6}$/.test(pin) && (await verifyPin(pin, me.pin)).match;
  } else {
    const password = typeof body.password === "string" ? body.password : "";
    ok = password.length > 0 && password.length <= 200 && (await verifyPassword(password, me.passwordHash!).catch(() => false));
  }

  if (!ok) {
    const day = await checkRateLimit(keys.perDay, L.perDay.max, L.perDay.windowMs);
    // ten wrong today: someone else probably holds this phone
    if (day.remaining === 0 || day.limited) {
      await clearSession();
      return reply({ error: "Too many wrong PINs, so this phone is signed out. Sign in again with your PIN.", signedOut: true }, 403);
    }
    return reply({ error: method === "pin" ? "That PIN is not right. Try again." : "That password is not right. Try again.", wrong: true }, 403);
  }

  const until = await grantPrivateUnlock(session.id);
  if (!until) return reply({ error: "Your details cannot be opened right now. Try again later." }, 503);
  return reply({ unlocked: true, until: until.toISOString() });
}
