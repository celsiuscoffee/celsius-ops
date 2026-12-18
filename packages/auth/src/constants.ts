/**
 * @celsius/auth — Constants
 */

export const COOKIE_NAME = "celsius-session";

export const SESSION_MAX_AGE = 60 * 60 * 12; // 12 hours (one shift + buffer)

/**
 * The longest a sign-in may last: the Staff app's "This is my phone" sign-in
 * for crew (Ammar, 18 Dec 2026: make the Staff app seamless like Gosamē's).
 * Every session is SESSION_MAX_AGE unless its app asks for longer, and none
 * lives past this.
 */
export const LONGEST_SESSION_MAX_AGE = 60 * 60 * 24 * 30; // 30 days

/**
 * How long a session lasts, in seconds: what the app asked for, kept between
 * one minute and LONGEST_SESSION_MAX_AGE; SESSION_MAX_AGE when it asked for
 * nothing usable. Pure.
 */
export function sessionMaxAge(requested?: number): number {
  if (typeof requested !== "number" || !Number.isFinite(requested) || requested <= 0) return SESSION_MAX_AGE;
  return Math.min(LONGEST_SESSION_MAX_AGE, Math.max(60, Math.floor(requested)));
}

export function getJwtSecret(): Uint8Array {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error(
      "[auth] JWT_SECRET environment variable is not set. " +
      "Set it in your .env file or Vercel environment variables."
    );
  }
  return new TextEncoder().encode(secret);
}

/**
 * Cookie domain for cross-subdomain sharing.
 * Set AUTH_COOKIE_DOMAIN=.celsiuscoffee.com in production.
 * Leave unset for localhost development.
 */
export function getCookieDomain(): string | undefined {
  return process.env.AUTH_COOKIE_DOMAIN || undefined;
}
