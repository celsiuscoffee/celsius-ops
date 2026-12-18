import { normaliseModifiers } from "@celsius/db";

// PURE packaging-rule expansion (no DB imports, so it unit-tests under vitest).
// Cups, lids, straws and boxes live in PackagingRule (Inventory → Packaging),
// not in the recipe BOM. A per-item rule fires for every matching sold line;
// a per-order rule (Grab carrier bag) fires once per matching order.
//
// Shared by the inventory reports (report-sales.ts re-exports these) and the
// consumption engine, so the stock that comes off the shelf is the same stock
// the variance report expects to come off.

export type PackagingRuleLite = {
  productId: string;
  quantity: number;
  scope: "ALL" | "CATEGORY" | "ITEMS";
  category: string | null;
  menuIds: string[];
  channel: "ALL" | "DINE_IN" | "TAKEAWAY" | "GRAB" | "DELIVERY";
  modifier: string | null;
  perOrder: boolean;
};

export type PackagingLine = {
  orderId: string;
  menuId: string | null;
  qty: number;
  modifiers: unknown;
  orderType: string | null;
  source: string | null;
};

/** Recipe serviceMode gate for a sold line. Grab is fulfilled in takeaway packaging. */
export function toServiceMode(line: { orderType: string | null; source: string | null }): "DINE_IN" | "TAKEAWAY" | null {
  if (line.source === "grabfood") return "TAKEAWAY";
  if (line.orderType === "dine_in") return "DINE_IN";
  if (line.orderType === "takeaway" || line.orderType === "pickup") return "TAKEAWAY";
  return null;
}

export function ruleAppliesToMenu(rule: PackagingRuleLite, menu: { id: string; category: string | null }): boolean {
  if (rule.scope === "ALL") return true;
  if (rule.scope === "CATEGORY") return (menu.category ?? "") === (rule.category ?? "");
  return rule.menuIds.includes(menu.id);
}

/** Does a rule's channel match how this line was fulfilled? */
export function ruleAppliesToChannel(rule: PackagingRuleLite, line: { orderType: string | null; source: string | null }): boolean {
  const isGrab = line.source === "grabfood";
  switch (rule.channel) {
    case "ALL": return true;
    case "GRAB": return isGrab;
    case "DELIVERY": return false; // no delivery channel is wired into sales today
    case "TAKEAWAY": return toServiceMode(line) === "TAKEAWAY";
    case "DINE_IN": return toServiceMode(line) === "DINE_IN";
  }
}

/** Per-item packaging consumed by one sold line (base units, keyed by product). */
export function expandPackagingForLine(
  line: Pick<PackagingLine, "qty" | "modifiers" | "orderType" | "source">,
  menu: { id: string; category: string | null },
  rules: PackagingRuleLite[],
): Map<string, number> {
  const mods = new Set(normaliseModifiers(line.modifiers));
  const out = new Map<string, number>();
  for (const r of rules) {
    if (r.perOrder) continue;
    if (!ruleAppliesToMenu(r, menu)) continue;
    if (!ruleAppliesToChannel(r, line)) continue;
    if (r.modifier && !mods.has(r.modifier)) continue;
    const qty = r.quantity * line.qty;
    if (qty === 0) continue;
    out.set(r.productId, (out.get(r.productId) ?? 0) + qty);
  }
  return out;
}

/**
 * Per-order packaging (carrier bags) across a set of sold lines: a per-order
 * rule fires once per distinct order whose channel matches and which contains
 * at least one line the rule's scope covers.
 */
export function expandPerOrderPackaging(
  lines: PackagingLine[],
  menuById: Map<string, { id: string; category: string | null }>,
  rules: PackagingRuleLite[],
): Map<string, number> {
  const out = new Map<string, number>();
  const perOrderRules = rules.filter((r) => r.perOrder);
  if (perOrderRules.length === 0) return out;
  const fired = new Set<string>(); // `${orderId}|${ruleIdx}`
  for (const l of lines) {
    const menu = l.menuId ? menuById.get(l.menuId) : undefined;
    perOrderRules.forEach((r, idx) => {
      const key = `${l.orderId}|${idx}`;
      if (fired.has(key)) return;
      if (!ruleAppliesToChannel(r, l)) return;
      if (r.scope !== "ALL" && (!menu || !ruleAppliesToMenu(r, menu))) return;
      fired.add(key);
      out.set(r.productId, (out.get(r.productId) ?? 0) + r.quantity);
    });
  }
  return out;
}
