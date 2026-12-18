import { describe, expect, it } from "vitest";
import { SignJWT } from "jose";
import { signUnlockToken, unlockTokenUntil } from "./private-unlock-token";
import { PRIVATE_UNLOCK_SECONDS, confirmWith, msUntilLocked } from "./private-unlock";

const SECRET = "test-secret";

describe("private unlock token", () => {
  it("opens for its own person for 10 minutes", async () => {
    const now = Date.now();
    const { token, until } = await signUnlockToken("u1", SECRET, now);
    expect(until.getTime() - now).toBeLessThanOrEqual(PRIVATE_UNLOCK_SECONDS * 1000);
    expect(await unlockTokenUntil(token, "u1", SECRET, now)).not.toBeNull();
    expect(await unlockTokenUntil(token, "u2", SECRET, now)).toBeNull();
    expect(await unlockTokenUntil(token, "u1", "other", now)).toBeNull();
    expect(await unlockTokenUntil(token, "u1", SECRET, now + (PRIVATE_UNLOCK_SECONDS + 5) * 1000)).toBeNull();
  });

  it("is never a session token", async () => {
    const session = await new SignJWT({ id: "u1" }).setProtectedHeader({ alg: "HS256" }).setSubject("u1")
      .setIssuedAt().setExpirationTime("1h").sign(new TextEncoder().encode(SECRET));
    expect(await unlockTokenUntil(session, "u1", SECRET)).toBeNull();
    expect(await unlockTokenUntil(null, "u1", SECRET)).toBeNull();
  });

  it("knows what to confirm with and when it locks", () => {
    expect(confirmWith({ pin: "x" })).toBe("pin");
    expect(confirmWith({ passwordHash: "x" })).toBe("password");
    expect(confirmWith({})).toBeNull();
    expect(msUntilLocked(new Date(Date.now() - 1000).toISOString())).toBe(0);
    expect(msUntilLocked(null)).toBe(0);
  });
});
