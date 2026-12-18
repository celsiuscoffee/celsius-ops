import { describe, expect, it } from "vitest";
import { jumpReason } from "./run";

const prev = { madeAt: new Date("2026-10-25T21:00:00Z"), methodVersion: "forecast@1 weekday-damped" };

describe("why a forecast may jump", () => {
  it("days marked unusual after the last forecast explain it (the trial runs, 26 Oct 2026)", () => {
    const set = [new Date("2026-10-26T14:00:00Z"), new Date("2026-10-26T14:00:01Z"), new Date("2026-10-20T00:00:00Z")];
    expect(jumpReason(prev, set, "forecast@1 weekday-damped")).toBe("2 days were marked unusual since the last forecast, so the history it rests on changed.");
  });
  it("a new method explains it", () => {
    expect(jumpReason(prev, [], "forecast@2")).toBe("The method changed since the last forecast (forecast@1 weekday-damped → forecast@2).");
  });
  it("nothing changed: no reason, so the verifier holds a big move", () => {
    expect(jumpReason(prev, [new Date("2026-10-20T00:00:00Z")], "forecast@1 weekday-damped")).toBeNull();
    expect(jumpReason(null, [new Date()], "x")).toBeNull();
  });
});
