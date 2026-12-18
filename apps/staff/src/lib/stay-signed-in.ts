// Stay signed in (Ammar, 18 Dec 2026: "make it seamless like the ones we have
// in Gosamē"). A sign-in lasted 12 hours, so crew typed their PIN about once a
// shift, usually right as they tried to clock in. Now a crew sign-in on the
// person's own phone lasts 30 days, as in Gosamē's Staff app: the clock-in
// selfie already shows who it is, and personal details and payslips ask for
// the PIN again (lib/private-unlock.ts). A shared or borrowed phone keeps the
// 12 hours.
//
// Crew only (role STAFF). The session cookie is shared across
// *.celsiuscoffee.com, so a manager's, admin's or owner's sign-in also opens
// the back office; theirs keep the 12 hours.
//
// Fixed, not rolling: the 30 days count from the sign-in, so a lost phone is
// signed out at the latest 30 days after it was last signed in, and nothing
// extends a session without the PIN. Signing out ends it at once, and
// /api/auth/me checks the person against the database every time the app
// opens (signInStillStands). Pure: the login page and the sign-in routes both
// read it.

// Pure and imported by the login page (a client component), so it must not
// import @celsius/auth, which pulls in next/headers. Same value as its
// SESSION_MAX_AGE.
const SESSION_MAX_AGE = 60 * 60 * 12;

/** "This is my phone": a crew sign-in lasts this many days. */
export const OWN_PHONE_DAYS = 30;
export const OWN_PHONE_MAX_AGE = OWN_PHONE_DAYS * 24 * 60 * 60;

/** A shared or borrowed phone, and every manager/admin/owner: the usual sign-in. */
export const SHARED_PHONE_HOURS = 12;

/** Roles that may stay signed in for 30 days. */
const LONG_SIGN_IN_ROLES = new Set(["STAFF"]);

/**
 * The length a sign-in asks @celsius/auth for. Only an explicit `ownPhone:
 * true` from a crew member gives 30 days; anything else (an old page that
 * sends nothing, "yes", 1, a manager) leaves it to the 12-hour default.
 */
export function signInMaxAge(ownPhone: unknown, role: unknown): number | undefined {
  return ownPhone === true && typeof role === "string" && LONG_SIGN_IN_ROLES.has(role) ? OWN_PHONE_MAX_AGE : undefined;
}

/**
 * Seconds left on a session (its `exp`, in seconds), so a session re-made
 * mid-way (a manager switching outlet, a PIN change) ends when the old one
 * would have and is never made longer. At least a minute; undefined when
 * there is no `exp`.
 */
export function secondsLeft(exp: unknown, nowMs = Date.now()): number | undefined {
  if (typeof exp !== "number" || !Number.isFinite(exp)) return undefined;
  return Math.max(60, Math.floor(exp - nowMs / 1000));
}

/**
 * Is this a long ("This is my phone") sign-in? Those are the ones that need
 * the PIN again for private details. Read from the token's own iat/exp, so a
 * 12-hour sign-in, and the native app's bearer tokens, behave as before.
 */
export function isLongSignIn(token: { iat?: unknown; exp?: unknown } | null | undefined): boolean {
  if (!token || typeof token.iat !== "number" || typeof token.exp !== "number") return false;
  return token.exp - token.iat > SESSION_MAX_AGE + 60;
}

/**
 * Does a sign-in still stand? It can last 30 days, so the app checks the
 * person against the database every time it opens (/api/auth/me): someone HR
 * has deactivated is signed out at once, and so is someone whose role changed
 * (a new sign-in carries the new role). Setting User.tokenRevokedAt ends every
 * sign-in made before it. The caller only asks this with a row read, or null
 * for no row; a database error is not an answer.
 */
export function signInStillStands(
  token: { role?: string | null; iat?: number | null } | null | undefined,
  row: { status?: string | null; role?: string | null; tokenRevokedAt?: Date | null } | null | undefined,
): boolean {
  if (!token || !row) return false;
  if (row.status !== "ACTIVE") return false;
  if (signedOutSince(token.iat, row.tokenRevokedAt)) return false;
  return typeof token.role === "string" && String(row.role) === token.role;
}

/** Was this sign-in (its `iat`, in seconds) made before the person was signed out everywhere? */
export function signedOutSince(iat: unknown, revokedAt: Date | null | undefined): boolean {
  if (!(revokedAt instanceof Date) || Number.isNaN(revokedAt.getTime())) return false;
  if (typeof iat !== "number" || !Number.isFinite(iat)) return true;
  return iat < Math.floor(revokedAt.getTime() / 1000);
}

/**
 * The login page remembers the choice on the device: a shared phone that was
 * set to "not my phone" stays that way for the next person. On by default.
 */
export const OWN_PHONE_STORAGE_KEY = "staff_own_phone";
export const ownPhoneFromStorage = (stored: string | null): boolean => stored !== "0";
