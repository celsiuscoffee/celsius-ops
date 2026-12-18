import { describe, it, expect, beforeEach } from "vitest";
import { getJwtSecret, SESSION_MAX_AGE } from "../constants";

describe("constants", () => {
  beforeEach(() => {
    delete process.env.JWT_SECRET;
  });

  it("throws if JWT_SECRET is not set", () => {
    expect(() => getJwtSecret()).toThrow("JWT_SECRET environment variable is not set");
  });

  it("returns secret when JWT_SECRET is set", () => {
    process.env.JWT_SECRET = "my-test-secret";
    const secret = getJwtSecret();
    expect(secret).toBeInstanceOf(Uint8Array);
    expect(secret.length).toBeGreaterThan(0);
  });

  it("session max age is 12 hours", () => {
    expect(SESSION_MAX_AGE).toBe(60 * 60 * 12);
  });
});

describe("sessionMaxAge", () => {
  it("is 12 hours unless an app asks for longer, never past 30 days", async () => {
    const { sessionMaxAge, SESSION_MAX_AGE, LONGEST_SESSION_MAX_AGE } = await import("../constants");
    expect(sessionMaxAge()).toBe(SESSION_MAX_AGE);
    expect(sessionMaxAge(-5)).toBe(SESSION_MAX_AGE);
    expect(sessionMaxAge(Number.NaN)).toBe(SESSION_MAX_AGE);
    expect(sessionMaxAge(10)).toBe(60);
    expect(sessionMaxAge(LONGEST_SESSION_MAX_AGE * 2)).toBe(LONGEST_SESSION_MAX_AGE);
    expect(sessionMaxAge(30 * 24 * 3600)).toBe(30 * 24 * 3600);
  });
});
