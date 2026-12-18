import { createHmac } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { PRIVATE_UNLOCK_SECONDS } from "./private-unlock";

// The unlock token (lib/private-unlock.ts): a short JWT naming the person who
// typed their PIN, valid 10 minutes. Signed with its own key, derived from
// JWT_SECRET for this one purpose, so it can never pass as a session token
// and a session token can never pass as an unlock. Server only; pure.

const PURPOSE = "celsius-staff-private-unlock";

const keyFor = (secret: string) => new Uint8Array(createHmac("sha256", secret).update(PURPOSE).digest());

/** Sign an unlock for this person, from `nowMs` for 10 minutes. */
export async function signUnlockToken(userId: string, secret: string, nowMs = Date.now()): Promise<{ token: string; until: Date }> {
  const iat = Math.floor(nowMs / 1000);
  const exp = iat + PRIVATE_UNLOCK_SECONDS;
  const token = await new SignJWT({})
    .setProtectedHeader({ alg: "HS256", typ: "unlock" })
    .setSubject(userId)
    .setAudience(PURPOSE)
    .setIssuedAt(iat)
    .setExpirationTime(exp)
    .sign(keyFor(secret));
  return { token, until: new Date(exp * 1000) };
}

/**
 * When this person's unlock ends, or null: no token, someone else's, expired,
 * tampered, signed with another key, or issued for longer than 10 minutes.
 */
export async function unlockTokenUntil(token: string | null | undefined, userId: string, secret: string, nowMs = Date.now()): Promise<Date | null> {
  if (!token || !userId || !secret) return null;
  try {
    const { payload } = await jwtVerify(token, keyFor(secret), {
      algorithms: ["HS256"],
      audience: PURPOSE,
      subject: userId,
      typ: "unlock",
      currentDate: new Date(nowMs),
      maxTokenAge: PRIVATE_UNLOCK_SECONDS,
      requiredClaims: ["iat", "exp"],
    });
    if (typeof payload.exp !== "number" || typeof payload.iat !== "number") return null;
    if (payload.exp - payload.iat > PRIVATE_UNLOCK_SECONDS) return null;
    return new Date(payload.exp * 1000);
  } catch {
    return null;
  }
}
