import { describe, expect, it } from "vitest";
import { backTarget, fromParam, fromQuery, hasInAppHistory, withFrom } from "./back-target";

describe("where Back goes", () => {
  it("to the screen before when it is the app's own", () => {
    // Today › Leave: the page was first loaded on Today, so Leave has a screen of the app's before it
    expect(hasInAppHistory({ historyLength: 3, landingPath: "/home", path: "/hr/leave" })).toBe(true);
    expect(backTarget({ inApp: true, from: "/home", fallback: "/hr" })).toBe("history");
  });

  it("opened cold (a notification, a reload): where the link said it came from, else the fallback", () => {
    expect(hasInAppHistory({ historyLength: 1, landingPath: "/hr/leave", path: "/hr/leave" })).toBe(false);
    // a notification opened in a window already on another page: that page is not where this screen came from
    expect(hasInAppHistory({ historyLength: 4, landingPath: "/hr/leave", path: "/hr/leave" })).toBe(false);
    expect(backTarget({ inApp: false, from: "/home", fallback: "/hr" })).toBe("/home");
    expect(backTarget({ inApp: false, from: null, fallback: "/hr" })).toBe("/hr");
  });

  it("a board that changes its own day keeps its path, so it is still the first screen", () => {
    expect(hasInAppHistory({ historyLength: 1, landingPath: "/hr/whos-working", path: "/hr/whos-working" })).toBe(false);
  });

  it("trusts the history when the browser can't say where the page was first loaded", () => {
    expect(hasInAppHistory({ historyLength: 2, landingPath: null, path: "/hr/leave" })).toBe(true);
    expect(hasInAppHistory({ historyLength: 1, landingPath: null, path: "/hr/leave" })).toBe(false);
  });
});

describe("from", () => {
  it("is a path in this app, never another site", () => {
    expect(fromParam("?from=%2Fhome")).toBe("/home");
    expect(fromParam("?date=2026-11-06&from=/home")).toBe("/home");
    expect(fromParam("?from=/pay/review?month=2026-10")).toBe("/pay/review?month=2026-10");
    for (const bad of ["?from=https://evil.example", "?from=//evil.example", "?from=/\\evil", "?from=javascript:alert(1)", "?from=", "?x=1", "?from=/a b"]) {
      expect(fromParam(bad)).toBeNull();
    }
  });

  it("goes on links and along a flow", () => {
    expect(withFrom("/hr/leave", "/home")).toBe("/hr/leave?from=%2Fhome");
    expect(withFrom("/hr/whos-working?date=2026-11-06", "/home")).toBe("/hr/whos-working?date=2026-11-06&from=%2Fhome");
    expect(fromQuery("?month=2026-10&from=%2Fhome")).toBe("&from=%2Fhome");
    expect(fromQuery("?month=2026-10")).toBe("");
  });
});
