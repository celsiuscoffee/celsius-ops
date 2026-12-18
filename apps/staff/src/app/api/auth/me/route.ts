import { NextResponse } from "next/server";
import { clearSession, getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { signInStillStands } from "@/lib/stay-signed-in";

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  // Fetch moduleAccess + current outlet from DB (not trusted from the JWT).
  // moduleAccess is always returned fresh so access-preset changes propagate
  // on the next app launch. outletId is FILLED from the DB only when the token
  // lacks one — so a stale/old session (e.g. logged in before an outlet was
  // assigned) self-heals, while a manager who deliberately switched outlets
  // (token outletId set) keeps their selection.
  const user = await prisma.user.findUnique({
    where: { id: session.id },
    select: {
      moduleAccess: true, outletId: true, outlet: { select: { name: true } },
      status: true, role: true, tokenRevokedAt: true,
    },
  });

  // A crew sign-in can last 30 days (lib/stay-signed-in.ts), and the app asks
  // this every time it opens, so this is where it is checked against the
  // person's row: deactivated, role changed since signing in, or signed out
  // on every phone (User.tokenRevokedAt) since this sign-in: signed out now.
  if (!signInStillStands(session as { role?: string; iat?: number }, user)) {
    await clearSession();
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  return NextResponse.json(
    {
      ...session,
      outletId: session.outletId ?? user?.outletId ?? null,
      outletName: session.outletName ?? user?.outlet?.name ?? null,
      moduleAccess: user?.moduleAccess ?? {},
    },
    { headers: { "Cache-Control": "private, max-age=60" } },
  );
}
