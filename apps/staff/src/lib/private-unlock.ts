// Personal details and payslips ask for the PIN again on a long sign-in
// (lib/stay-signed-in.ts; Ammar, 18 Dec 2026, "seamless like Gosamē": a crew
// sign-in lasts 30 days on their own phone, as in Gosamē's Staff app, which
// asks for the PIN again only for bank and personal details). One PIN opens
// Me › Personal info and Shifts › Payslips for 10 minutes on that phone; the
// server refuses to show or save them without it (lib/private-unlock.server.ts).
// A 12-hour sign-in (a shared phone, managers, the native app) is not asked.
//
// Pure and safe in the browser: names, limits and the rules. The signed token
// is lib/private-unlock-token.ts, the cookie and guard .server.ts.

/** The cookie that holds the unlock: httpOnly, sent only to the HR APIs. */
export const PRIVATE_UNLOCK_COOKIE = "celsius-staff-private";
/** Every private API lives under this path, so the cookie goes nowhere else. */
export const PRIVATE_UNLOCK_PATH = "/api/hr";
/** Where the PIN is checked. */
export const PRIVATE_UNLOCK_ROUTE = "/api/hr/unlock";

/** One PIN keeps the details open this long on the phone. */
export const PRIVATE_UNLOCK_MINUTES = 10;
export const PRIVATE_UNLOCK_SECONDS = PRIVATE_UNLOCK_MINUTES * 60;

/**
 * Wrong PINs. Ten wrong in a day signs the phone out: someone else probably
 * holds it, and signing in again needs the PIN at the login screen. A sign-in
 * that lasts 30 days needs this; five a minute alone would let a found phone
 * try 7,200 PINs a day.
 */
export const UNLOCK_LIMITS = {
  perMinute: { max: 5, windowMs: 60_000 },
  perDay: { max: 10, windowMs: 24 * 60 * 60_000 },
} as const;

export const unlockKeys = (userId: string) => ({
  perMinute: `private-pin:${userId}`,
  perDay: `private-pin-day:${userId}`,
});

/** What the person confirms with: their PIN; someone with only a password, the password. */
export type ConfirmWith = "pin" | "password";

export function confirmWith(u: { pin?: string | null; passwordHash?: string | null } | null | undefined): ConfirmWith | null {
  if (u?.pin) return "pin";
  if (u?.passwordHash) return "password";
  return null;
}

/** What the private APIs answer while the details are locked (403, never 401: a 401 means "signed out"). */
export type LockedBody = { error: string; locked: true };
export const LOCKED_MESSAGE = "Confirm it is you first.";

/** What the unlock route answers. `needed` is false on a 12-hour sign-in: nothing is locked. */
export type UnlockStatus = { needed: boolean; unlocked: boolean; until: string | null; confirmWith: ConfirmWith | null };
export type UnlockResult =
  | { unlocked: true; until: string }
  | { error: string; wrong?: true; signedOut?: true; noPin?: true };

/** Milliseconds until the details lock again on this screen; 0 once they have. */
export function msUntilLocked(until: string | null | undefined, nowMs = Date.now()): number {
  if (!until) return 0;
  const t = Date.parse(until);
  return Number.isFinite(t) ? Math.max(0, t - nowMs) : 0;
}
