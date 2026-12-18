import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import type { SessionUser } from "@celsius/auth";
import { isLongSignIn } from "./stay-signed-in";
import {
  LOCKED_MESSAGE, PRIVATE_UNLOCK_COOKIE, PRIVATE_UNLOCK_PATH, PRIVATE_UNLOCK_SECONDS, type LockedBody,
} from "./private-unlock";
import { signUnlockToken, unlockTokenUntil } from "./private-unlock-token";

// The server half of "PIN again for personal details and payslips"
// (lib/private-unlock.ts). Only a long ("This is my phone") sign-in is asked;
// a 12-hour one, and the native app's bearer tokens, pass as before. No
// JWT_SECRET on a long sign-in: locked (fails closed).

const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "strict" as const,
  path: PRIVATE_UNLOCK_PATH,
};

/** Does this session need the PIN again for private details? */
export const needsPrivateUnlock = (session: SessionUser | null | undefined) =>
  isLongSignIn(session as { iat?: unknown; exp?: unknown } | null);

/** When this person's unlock on this phone ends, or null while locked. */
export async function privateUnlockedUntil(userId: string): Promise<Date | null> {
  const secret = process.env.JWT_SECRET;
  if (!secret) return null;
  return unlockTokenUntil((await cookies()).get(PRIVATE_UNLOCK_COOKIE)?.value, userId, secret);
}

/** Open the details on this phone for 10 minutes: right after the person's PIN (or password) was checked. */
export async function grantPrivateUnlock(userId: string): Promise<Date | null> {
  const secret = process.env.JWT_SECRET;
  if (!secret) return null;
  const { token, until } = await signUnlockToken(userId, secret);
  (await cookies()).set(PRIVATE_UNLOCK_COOKIE, token, { ...cookieOptions, maxAge: PRIVATE_UNLOCK_SECONDS });
  return until;
}

/** The private APIs' answer while locked: 403, so the app asks for the PIN instead of signing the person out. */
export function lockedResponse(): NextResponse<LockedBody> {
  return NextResponse.json({ error: LOCKED_MESSAGE, locked: true as const }, { status: 403, headers: { "Cache-Control": "private, no-store" } });
}

/**
 * The guard for a private API: null when it may go ahead (a 12-hour sign-in,
 * or unlocked on this phone), else the 403 to return.
 */
export async function privateGuard(session: SessionUser): Promise<NextResponse<LockedBody> | null> {
  if (!needsPrivateUnlock(session)) return null;
  return (await privateUnlockedUntil(session.id)) ? null : lockedResponse();
}
