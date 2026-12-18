import { cookies } from "next/headers";
import * as base from "@celsius/auth";
import { PRIVATE_UNLOCK_COOKIE, PRIVATE_UNLOCK_PATH } from "./private-unlock";

export {
  type SessionUser,
  type SessionOptions,
  type UserRole,
  AuthError,
  COOKIE_NAME,
  getSession,
  createToken,
  verifyToken,
  getUserFromHeaders,
  getUserFromBearer,
  getUser,
  requireRole,
  requireAuth,
} from "@celsius/auth";

/**
 * Sign in. A new session locks personal details and payslips again on this
 * phone (lib/private-unlock.ts): an unlock left behind never carries over to
 * whoever signs in next. `maxAge`: 30 days for a crew member's "This is my
 * phone" (lib/stay-signed-in.ts), else 12 hours.
 */
export async function createSession(user: base.SessionUser, opts: base.SessionOptions = {}): Promise<string> {
  const token = await base.createSession(user, opts);
  (await cookies()).delete({ name: PRIVATE_UNLOCK_COOKIE, path: PRIVATE_UNLOCK_PATH });
  return token;
}

/** Sign out on this phone, at once: the session and any open unlock. */
export async function clearSession(): Promise<void> {
  await base.clearSession();
  (await cookies()).delete({ name: PRIVATE_UNLOCK_COOKIE, path: PRIVATE_UNLOCK_PATH });
}
