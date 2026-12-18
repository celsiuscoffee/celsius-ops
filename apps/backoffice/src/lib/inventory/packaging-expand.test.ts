import { describe, expect, it } from "vitest";
import { expandPackagingForLine, expandPerOrderPackaging, type PackagingRuleLite } from "./packaging-expand";

const rule = (r: Partial<PackagingRuleLite>): PackagingRuleLite => ({
  productId: "p", quantity: 1, scope: "ALL", category: null, menuIds: [], channel: "ALL", modifier: null, perOrder: false, ...r,
});
const drink = { id: "latte", category: "Drinks" };

describe("packaging expansion", () => {
  const rules = [
    rule({ productId: "iced-cup", scope: "CATEGORY", category: "Drinks", channel: "TAKEAWAY", modifier: "Iced" }),
    rule({ productId: "hot-cup", scope: "CATEGORY", category: "Drinks", channel: "TAKEAWAY", modifier: "Hot" }),
    rule({ productId: "bag", channel: "GRAB", perOrder: true }),
  ];
  it("charges the right cup per takeaway drink, from either channel's modifier shape", () => {
    const pos = expandPackagingForLine({ qty: 2, modifiers: [{ name: "Iced" }], orderType: "takeaway", source: "pos" }, drink, rules);
    expect(pos.get("iced-cup")).toBe(2);
    const app = expandPackagingForLine({ qty: 1, modifiers: { selections: [{ label: "Hot" }] }, orderType: "pickup", source: "app_ios" }, drink, rules);
    expect(app.get("hot-cup")).toBe(1);
  });
  it("charges nothing for dine-in, and a Grab bag once per order", () => {
    expect(expandPackagingForLine({ qty: 1, modifiers: [{ name: "Iced" }], orderType: "dine_in", source: "pos" }, drink, rules).size).toBe(0);
    const lines = [
      { orderId: "o1", menuId: "latte", qty: 1, modifiers: [], orderType: "takeaway", source: "grabfood" },
      { orderId: "o1", menuId: "latte", qty: 1, modifiers: [], orderType: "takeaway", source: "grabfood" },
    ];
    expect(expandPerOrderPackaging(lines, new Map([["latte", drink]]), rules).get("bag")).toBe(1);
  });
});
