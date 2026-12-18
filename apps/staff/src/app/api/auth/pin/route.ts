import { NextResponse, NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { createSession } from "@/lib/auth";
import { verifyPin, hashPin } from "@celsius/auth";
import { checkRateLimit } from "@/lib/rate-limit";
import { signInMaxAge } from "@/lib/stay-signed-in";

export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const { limited, retryAfterMs } = await checkRateLimit(`pin:${ip}`, 10, 300_000);
  if (limited) {
    return NextResponse.json(
      { error: "Too many PIN attempts. Please try again later." },
      { status: 429, headers: { "Retry-After": String(Math.ceil(retryAfterMs / 1000)) } }
    );
  }

  const { pin, outletId, ownPhone } = await req.json();

  // PINs are exactly 6 digits (owner ruling 2026-08-19). pin-native already
  // enforced 6; this web-login route only required ≥4, so it stayed
  // inconsistent with what change-pin now writes.
  if (!/^\d{6}$/.test(pin || "")) {
    return NextResponse.json({ error: "PIN must be 6 digits" }, { status: 400 });
  }

  // Find users with PINs — OWNER/ADMIN can log in to any outlet,
  // STAFF are scoped to their assigned outlet to prevent collisions
  const users = await prisma.user.findMany({
    where: { pin: { not: null }, status: "ACTIVE" },
    include: { outlet: { select: { name: true } } },
  });

  // Find ALL matches to detect duplicates
  const matches: (typeof users)[number][] = [];
  for (const u of users) {
    if (u.role !== "OWNER" && u.role !== "ADMIN" && !u.appAccess.includes("ops")) continue;
    // Staff must belong to the selected outlet; owners/admins can access any
    // Managers may have multiple outlets via outletIds array
    if (outletId && u.role !== "OWNER" && u.role !== "ADMIN" && u.outletId !== outletId && !u.outletIds.includes(outletId)) continue;
    const { match, needsRehash } = await verifyPin(pin, u.pin);
    if (match) {
      if (needsRehash) {
        await prisma.user.update({
          where: { id: u.id },
          data: { pin: await hashPin(pin) },
        });
      }
      matches.push(u);
    }
  }

  if (matches.length === 0) {
    return NextResponse.json({ error: "Invalid PIN" }, { status: 401 });
  }

  if (matches.length > 1) {
    // Names stay server-side only: this response reaches UNAUTHENTICATED
    // callers, so echoing the colliding accounts leaked real staff names and
    // confirmed the guessed PIN was live. Ops can identify the pair from logs.
    const names = matches.map((u) => u.name).join(", ");
    console.warn(`[AUTH] Duplicate PIN detected for: ${names}`);
    return NextResponse.json(
      { error: "PIN conflict. Ask your manager to reset your PIN." },
      { status: 409 },
    );
  }

  const matchedUser = matches[0];

  // Use the selected outlet for the session (allows owners to operate any outlet)
  const selectedOutlet = outletId
    ? await prisma.outlet.findUnique({ where: { id: outletId }, select: { name: true } })
    : matchedUser.outlet;

  // A PIN somebody else chose gets the holder exactly one destination: the
  // change-PIN screen. The flag rides in the token so middleware can gate
  // every route without a database round trip (see apps/staff/middleware.ts).
  const mustChangePin = matchedUser.mustChangePin === true;

  await createSession({
    id: matchedUser.id,
    name: matchedUser.name,
    role: matchedUser.role,
    outletId: outletId || matchedUser.outletId,
    outletName: selectedOutlet?.name ?? matchedUser.outlet?.name ?? null,
    mustChangePin,
  }, {
    // "This is my phone": a crew sign-in lasts 30 days (lib/stay-signed-in.ts);
    // anything else keeps the 12 hours.
    maxAge: signInMaxAge(ownPhone, matchedUser.role),
  });

  return NextResponse.json({
    id: matchedUser.id,
    name: matchedUser.name,
    role: matchedUser.role,
    moduleAccess: matchedUser.moduleAccess ?? {},
    mustChangePin,
  });
}
