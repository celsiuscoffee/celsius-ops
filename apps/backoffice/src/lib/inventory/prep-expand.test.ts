import { describe, expect, it } from "vitest";
import { classifyInHouse, dropCountedUsage, explodePrep, type PrepRecipeLite } from "./prep-expand";

const recipes = new Map<string, PrepRecipeLite>([
  // 10 pcs grilled chicken from 2,000 g raw chicken + 50 ml marinade
  ["grilled", { yieldQuantity: 10, items: [{ productId: "raw-chicken", quantityUsed: 2000 }, { productId: "marinade", quantityUsed: 50 }] }],
  // 1,000 ml marinade from 800 ml oil + 100 g chilli
  ["marinade", { yieldQuantity: 1000, items: [{ productId: "oil", quantityUsed: 800 }, { productId: "chilli", quantityUsed: 100 }] }],
]);

describe("explodePrep", () => {
  it("pushes in-house prepped products down to raw inputs, nested", () => {
    const { usage, exploded } = explodePrep(new Map([["grilled", 5], ["milk", 300]]), recipes, new Set(["grilled", "marinade"]));
    expect(usage.get("raw-chicken")).toBe(1000);
    expect(usage.get("oil")).toBeCloseTo(20);
    expect(usage.get("chilli")).toBeCloseTo(2.5);
    expect(usage.get("milk")).toBe(300);
    expect(usage.has("grilled")).toBe(false);
    expect(exploded.get("grilled")).toBe(5);
    expect(exploded.get("marinade")).toBeCloseTo(25);
  });

  it("leaves products the outlet receives ready-made alone", () => {
    const { usage } = explodePrep(new Map([["grilled", 5]]), recipes, new Set(["marinade"]));
    expect(usage.get("grilled")).toBe(5);
    expect(usage.has("raw-chicken")).toBe(false);
  });

  it("refuses bad yields and cycles instead of inventing numbers", () => {
    const bad = new Map<string, PrepRecipeLite>([
      ["a", { yieldQuantity: 0, items: [{ productId: "x", quantityUsed: 1 }] }],
      ["b", { yieldQuantity: 1, items: [{ productId: "c", quantityUsed: 1 }] }],
      ["c", { yieldQuantity: 1, items: [{ productId: "b", quantityUsed: 1 }] }],
    ]);
    const { usage } = explodePrep(new Map([["a", 2], ["b", 1]]), bad, new Set(["a", "b", "c"]));
    expect(usage.get("a")).toBe(2);
    expect(usage.get("b")).toBe(1); // b → c → b stops at the repeat
  });
});

describe("classifyInHouse", () => {
  it("one small delivery no longer flips a prepped item to bought-in", () => {
    const set = classifyInHouse({
      outputs: ["grilled", "sauce", "idle"],
      dailyUse: new Map([["grilled", 10], ["sauce", 100]]),
      // 30 days × 10/day = 300 used; 20 delivered → still made in-house.
      // sauce: 30 × 100 = 3,000 used; 2,500 delivered → bought-in.
      sourcedBase: new Map([["grilled", 20], ["sauce", 2500]]),
      windowDays: 30,
    });
    expect([...set]).toEqual(["grilled"]);
  });
});

describe("dropCountedUsage", () => {
  it("skips usage from sales the count already reflects", () => {
    const usage = new Map([["milk", 200], ["beans", 18]]);
    const cutoff = new Map([["milk", new Date("2026-12-01T10:00:00Z")]]);
    const before = dropCountedUsage(usage, new Date("2026-12-01T09:00:00Z"), cutoff);
    expect(before.has("milk")).toBe(false);
    expect(before.get("beans")).toBe(18);
    const after = dropCountedUsage(usage, new Date("2026-12-01T11:00:00Z"), cutoff);
    expect(after.get("milk")).toBe(200);
  });
});
