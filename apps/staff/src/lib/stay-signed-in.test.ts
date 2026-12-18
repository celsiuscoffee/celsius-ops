import { describe, expect, it } from "vitest";
import {
  OWN_PHONE_MAX_AGE, isLongSignIn, ownPhoneFromStorage, secondsLeft, signInMaxAge, signInStillStands, signedOutSince,
} from "./stay-signed-in";

describe("stay signed in", () => {
  it("gives 30 days only to crew who said it is their phone", () => {
    expect(signInMaxAge(true, "STAFF")).toBe(OWN_PHONE_MAX_AGE);
    expect(signInMaxAge(false, "STAFF")).toBeUndefined();
    expect(signInMaxAge("yes", "STAFF")).toBeUndefined();
    expect(signInMaxAge(undefined, "STAFF")).toBeUndefined();
    // the session cookie also opens the back office: managers and up keep 12 hours
    for (const role of ["MANAGER", "ADMIN", "OWNER", undefined]) expect(signInMaxAge(true, role)).toBeUndefined();
  });

  it("never makes a re-made session longer than the one it replaces", () => {
    const now = 1_700_000_000_000;
    expect(secondsLeft(now / 1000 + 3600, now)).toBe(3600);
    expect(secondsLeft(now / 1000 - 10, now)).toBe(60);
    expect(secondsLeft(undefined, now)).toBeUndefined();
  });

  it("tells a long sign-in from a 12-hour one", () => {
    expect(isLongSignIn({ iat: 0, exp: 12 * 3600 })).toBe(false);
    expect(isLongSignIn({ iat: 0, exp: OWN_PHONE_MAX_AGE })).toBe(true);
    expect(isLongSignIn({})).toBe(false);
    expect(isLongSignIn(null)).toBe(false);
  });

  it("signs out the deactivated, a changed role and anyone signed out everywhere", () => {
    const token = { role: "STAFF", iat: 1_000 };
    expect(signInStillStands(token, { status: "ACTIVE", role: "STAFF", tokenRevokedAt: null })).toBe(true);
    expect(signInStillStands(token, { status: "INACTIVE", role: "STAFF" })).toBe(false);
    expect(signInStillStands(token, { status: "ACTIVE", role: "MANAGER" })).toBe(false);
    expect(signInStillStands(token, null)).toBe(false);
    expect(signInStillStands(token, { status: "ACTIVE", role: "STAFF", tokenRevokedAt: new Date(2_000_000) })).toBe(false);
    expect(signInStillStands(token, { status: "ACTIVE", role: "STAFF", tokenRevokedAt: new Date(500_000) })).toBe(true);
    expect(signedOutSince(undefined, new Date(1))).toBe(true);
  });

  it("remembers a shared phone", () => {
    expect(ownPhoneFromStorage(null)).toBe(true);
    expect(ownPhoneFromStorage("1")).toBe(true);
    expect(ownPhoneFromStorage("0")).toBe(false);
  });
});
