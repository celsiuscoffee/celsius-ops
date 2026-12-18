import { prisma } from "@/lib/prisma";
import type { Prisma } from "@celsius/db";
import { reasonMarker, type ConsumptionResult } from "@/lib/inventory/consumption";
import { isOpenMytDay } from "@/lib/inventory/myt-date";
import { expandSoldLine, type RecipeLine as ExpandRecipeLine } from "@celsius/db";
import { fetchSoldLines, loadPackagingRules } from "@/lib/inventory/report-sales";
import { expandPackagingForLine, expandPerOrderPackaging, toServiceMode } from "@/lib/inventory/packaging-expand";
import { classifyInHouse, dropCountedUsage, explodePrep, type PrepRecipeLite } from "@/lib/inventory/prep-expand";

// DB orchestration for the consumption engine (pure expansion in
// @celsius/db/recipe-expand, shared with the variance tooling).
//
// SAFETY: shadow by default. Live posting writes negative StockAdjustments +
// decrements StockBalance. Before arming, note that the POS DB trigger
// (pos_order_items_stock_ins → pos_apply_item_stock) ALREADY depletes stock at
// sale time for the POS channel — running both live would double-deduct. The
// plan of record (2026-08-17) is: validate this engine in shadow against the
// daily counts, then replace the trigger with it. Keep
// CONSUMPTION_ENGINE_ENABLED off until the trigger is dropped.
//
// Why this exists when the trigger does sale-time depletion: the trigger is
// POS-only (the customer app's `orders` are never depleted — 12–20% of
// ingredient demand), modifier-blind until the 2026-08-17 hotfix and modifier-
// ignoring after it, and writes no audit rows. This engine covers both
// channels, honours modifier scoping / oat substitution / service mode via
// expandSoldLine, and leaves a StockAdjustment per product per day.

/**
 * Transaction-scoped twin of lib/stock adjustStockBalance(…, null): decrement
 * the CANONICAL per-product balance row (productPackageId null) in base units
 * and clamp at zero. Lives here because the shared helper binds the global
 * client and can't join the posting transaction.
 */
async function decrementCanonicalBalance(tx: Prisma.TransactionClient, outletId: string, productId: string, qty: number) {
  const existing = await tx.stockBalance.findFirst({
    where: { outletId, productId, productPackageId: null },
    select: { id: true },
  });
  if (existing) {
    await tx.stockBalance.update({
      where: { id: existing.id },
      data: { quantity: { decrement: qty }, lastUpdated: new Date() },
    });
  } else {
    await tx.stockBalance.create({
      data: { outletId, productId, productPackageId: null, quantity: 0, lastUpdated: new Date() },
    });
  }
  await tx.stockBalance.updateMany({
    where: { outletId, productId, productPackageId: null, quantity: { lt: 0 } },
    data: { quantity: 0 },
  });
}

// Window for judging whether a prepped product arrives ready-made: deliveries
// over this span are compared with what sales use over the same span.
const PREP_SOURCED_WINDOW_DAYS = 30;

/**
 * Prep recipes for the products about to be consumed, and which of them this
 * outlet makes in-house (classifyInHouse). Walks nested prep so a prepped
 * input of a prepped product is loaded too.
 */
async function loadInHousePrep(
  outletId: string,
  dayUse: Map<string, number>,
  asOf: Date,
): Promise<{ recipes: Map<string, PrepRecipeLite>; inHouse: Set<string> }> {
  const recipes = new Map<string, PrepRecipeLite>();
  let frontier = [...dayUse.keys()];
  for (let depth = 0; depth < 3 && frontier.length; depth++) {
    const rows = await prisma.productRecipe.findMany({
      where: { outputProductId: { in: frontier.filter((id) => !recipes.has(id)) }, isActive: true },
      select: { outputProductId: true, yieldQuantity: true, items: { select: { productId: true, quantityUsed: true } } },
    });
    for (const r of rows) {
      recipes.set(r.outputProductId, {
        yieldQuantity: Number(r.yieldQuantity),
        items: r.items.map((i) => ({ productId: i.productId, quantityUsed: Number(i.quantityUsed) })),
      });
    }
    frontier = rows.flatMap((r) => r.items.map((i) => i.productId));
  }
  if (recipes.size === 0) return { recipes, inHouse: new Set() };

  // Nested prepped inputs have no direct sales use; give them the use implied
  // by their parent so they are judged on the same footing.
  const use = new Map(dayUse);
  for (const [out, r] of recipes) {
    const parentUse = use.get(out) ?? 0;
    if (parentUse <= 0 || r.yieldQuantity <= 0) continue;
    for (const it of r.items) {
      if (recipes.has(it.productId)) use.set(it.productId, (use.get(it.productId) ?? 0) + (it.quantityUsed * parentUse) / r.yieldQuantity);
    }
  }

  const since = new Date(asOf.getTime() - PREP_SOURCED_WINDOW_DAYS * 86_400_000);
  const outputs = [...recipes.keys()];
  const [received, transferred] = await Promise.all([
    prisma.receivingItem.findMany({
      where: { productId: { in: outputs }, receiving: { outletId, receivedAt: { gte: since, lt: asOf } } },
      select: { productId: true, receivedQty: true, productPackage: { select: { conversionFactor: true } } },
    }),
    prisma.stockTransferItem.findMany({
      where: {
        productId: { in: outputs },
        transfer: { toOutletId: outletId, status: { not: "CANCELLED" }, createdAt: { gte: since, lt: asOf } },
      },
      select: { productId: true, quantity: true, productPackage: { select: { conversionFactor: true } } },
    }),
  ]);
  const sourcedBase = new Map<string, number>();
  const factor = (p: { conversionFactor: unknown } | null) => {
    const f = p ? Number(p.conversionFactor) : 1;
    return Number.isFinite(f) && f > 0 ? f : 1;
  };
  for (const r of received) {
    sourcedBase.set(r.productId, (sourcedBase.get(r.productId) ?? 0) + Number(r.receivedQty) * factor(r.productPackage));
  }
  for (const t of transferred) {
    sourcedBase.set(t.productId, (sourcedBase.get(t.productId) ?? 0) + Number(t.quantity) * factor(t.productPackage));
  }
  return {
    recipes,
    inHouse: classifyInHouse({ outputs, dailyUse: use, sourcedBase, windowDays: PREP_SOURCED_WINDOW_DAYS }),
  };
}

/**
 * product → the latest moment a stock count captured it, for counts at this
 * outlet from the start of the posting day up to now. A count overwrites the
 * balance, so sales before that moment must not be deducted again.
 */
async function loadCountCutoffs(outletId: string, from: Date): Promise<Map<string, Date>> {
  const counts = await prisma.stockCount.findMany({
    where: {
      outletId,
      status: { in: ["SUBMITTED", "REVIEWED"] },
      OR: [{ finalizedAt: { gte: from } }, { finalizedAt: null, submittedAt: { gte: from } }],
    },
    select: {
      finalizedAt: true,
      submittedAt: true,
      items: { where: { countedQty: { not: null } }, select: { productId: true, countedAt: true } },
    },
  });
  const cutoff = new Map<string, Date>();
  for (const c of counts) {
    const applied = c.finalizedAt ?? c.submittedAt;
    if (!applied) continue;
    for (const it of c.items) {
      // The moment the item was counted, else when the count was applied.
      const at = it.countedAt && it.countedAt <= applied ? it.countedAt : applied;
      const prev = cutoff.get(it.productId);
      if (!prev || at > prev) cutoff.set(it.productId, at);
    }
  }
  return cutoff;
}

/**
 * Compute (and, when live, post) one outlet's consumption for a single MYT day.
 * `[dayStartUtc, dayEndUtc)` must bound that MYT day. Never throws on a single
 * outlet — caller aggregates results.
 */
export async function postOutletConsumption(opts: {
  outletId: string;
  outletName: string;
  /** @deprecated sales are read by outletId via fetchSoldLines; kept for callers. */
  loyaltyOutletId?: string | null;
  /** @deprecated see loyaltyOutletId. */
  pickupStoreId?: string | null;
  date: string;
  dayStartUtc: Date;
  dayEndUtc: Date;
  live: boolean;
  systemUserId?: string | null; // required to post live (StockAdjustment.adjustedById FK)
  /** @deprecated unused — both channels now carry a real per-order type. */
  takeawayRatio?: number;
}): Promise<ConsumptionResult> {
  const { outletId, outletName, date, dayStartUtc, dayEndUtc } = opts;
  // A day that has not closed in MYT is a PARTIAL day: posting it would lock a
  // fraction of the sales in as "the" consumption (the marker makes the day
  // idempotent, so the rest would never be posted). Refuse outright — the cron
  // defaults to yesterday, so only a manual ?date= can hit this.
  if (isOpenMytDay(date)) {
    throw new Error(`refusing to compute consumption for ${date}: MYT day not closed yet`);
  }
  // Live posting needs a real user for the adjustment's FK; without one we stay
  // in shadow mode no matter the flag.
  const live = opts.live && !!opts.systemUserId;

  // Per-LINE sales for the MYT day from BOTH channels (POS counter + Grab,
  // and the customer app: table-QR dine-in + pickup), via the same reader the
  // COGS and usage-variance reports use — so the stock that comes off the
  // shelf is exactly what the variance report expects to come off. Lines are
  // kept unaggregated because each line's modifiers decide which recipe rows
  // apply (temperature doses, oat substitution, Extra Shot).
  const sales = (
    await fetchSoldLines({ outletIds: [outletId], from: dayStartUtc, to: dayEndUtc })
  ).filter((s) => s.outletId === outletId);

  const soldMenuIds = new Set<string>();
  let itemsUnmapped = 0;
  for (const s of sales) {
    if (s.menuId) soldMenuIds.add(s.menuId);
    else itemsUnmapped += Number(s.qty);
  }

  // Full recipe rows for the sold menus — modifier and replacesProductId
  // included, because dropping them is exactly the bug that made the POS
  // trigger charge every coffee both milks and a double bean dose.
  const [recipes, menus, packagingRules] = await Promise.all([
    soldMenuIds.size
      ? prisma.menuIngredient.findMany({
          where: { menuId: { in: [...soldMenuIds] } },
          select: {
            menuId: true,
            productId: true,
            quantityUsed: true,
            serviceMode: true,
            modifier: true,
            replacesProductId: true,
          },
        })
      : Promise.resolve([]),
    soldMenuIds.size
      ? prisma.menu.findMany({ where: { id: { in: [...soldMenuIds] } }, select: { id: true, category: true } })
      : Promise.resolve([]),
    loadPackagingRules(),
  ]);
  const recipeMap = new Map<string, ExpandRecipeLine[]>();
  for (const r of recipes) {
    const arr = recipeMap.get(r.menuId) ?? [];
    arr.push({
      productId: r.productId,
      quantityUsed: Number(r.quantityUsed),
      serviceMode: r.serviceMode,
      modifier: r.modifier,
      replacesProductId: r.replacesProductId,
    });
    recipeMap.set(r.menuId, arr);
  }
  const menusWithoutRecipe = [...soldMenuIds].filter((m) => !recipeMap.has(m)).length;
  const menuById = new Map(menus.map((m) => [m.id, m]));

  // Each sold line → recipe ingredients + per-item packaging (cups, lids,
  // straws; never on the BOM) → in-house prep pushed down to raw inputs, then
  // anything a stock count has already captured is dropped. Done PER LINE so
  // the count cut-off can be applied at the sale's own time.
  const sold = sales.filter((s) => s.menuId && Number(s.qty) > 0);
  const addTo = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) ?? 0) + v);
  const lineUse = sold.map((s) => {
    const use = recipeMap.has(s.menuId!)
      ? expandSoldLine(
          { units: Number(s.qty), modifiers: s.modifiers, serviceMode: toServiceMode(s) },
          recipeMap.get(s.menuId!)!,
        )
      : new Map<string, number>();
    const menu = menuById.get(s.menuId!);
    if (menu && packagingRules.length) {
      for (const [pid, q] of expandPackagingForLine(s, menu, packagingRules)) addTo(use, pid, q);
    }
    return { at: s.createdAt, use };
  });
  // Per-order packaging (Grab carrier bags): once per order, at the order time.
  const byOrder = new Map<string, typeof sales>();
  for (const s of sales) byOrder.set(s.orderId, [...(byOrder.get(s.orderId) ?? []), s]);
  if (packagingRules.some((r) => r.perOrder)) {
    for (const lines of byOrder.values()) {
      const bag = expandPerOrderPackaging(lines, menuById, packagingRules);
      if (bag.size) lineUse.push({ at: lines[0].createdAt, use: bag });
    }
  }

  const packagingIds = new Set(packagingRules.map((r) => r.productId));
  const packagingUse = new Set<string>();
  const dayUse = new Map<string, number>();
  for (const l of lineUse) {
    for (const [pid, q] of l.use) {
      addTo(dayUse, pid, q);
      if (packagingIds.has(pid)) packagingUse.add(pid);
    }
  }

  const { recipes: prepRecipes, inHouse } = await loadInHousePrep(outletId, dayUse, dayEndUtc);
  const cutoff = await loadCountCutoffs(outletId, dayStartUtc);

  const consumed = new Map<string, number>();
  const prepExploded = new Map<string, number>();
  for (const l of lineUse) {
    const { usage, exploded } = explodePrep(l.use, prepRecipes, inHouse);
    for (const [pid, q] of exploded) addTo(prepExploded, pid, q);
    for (const [pid, q] of dropCountedUsage(usage, l.at, cutoff)) addTo(consumed, pid, q);
  }

  // Idempotency: did we already post this outlet+date? (Read here for the
  // report; the LIVE path re-checks inside its transaction — see below.)
  const marker = reasonMarker(date);
  const already = await prisma.stockAdjustment.findFirst({
    where: { outletId, reason: marker },
    select: { id: true },
  });
  let alreadyPosted = !!already;

  const productMeta = consumed.size
    ? await prisma.product.findMany({ where: { id: { in: [...consumed.keys()] } }, select: { id: true, name: true, baseUom: true } })
    : [];
  const metaById = new Map(productMeta.map((p) => [p.id, p]));

  const lines = [...consumed.entries()]
    .map(([productId, quantity]) => ({
      productId,
      productName: metaById.get(productId)?.name ?? "—",
      baseUom: metaById.get(productId)?.baseUom ?? "",
      quantity: Math.round(quantity * 10000) / 10000,
    }))
    .filter((l) => l.quantity > 0)
    .sort((a, b) => b.quantity - a.quantity);

  // Live posting (gated + idempotent + ATOMIC). One StockAdjustment per product
  // carrying the marker, plus a base-unit stock decrement, all in ONE
  // transaction with the marker re-check inside it: a crash half-way used to
  // leave some products posted — and since the marker was then present, the
  // rest of the day was never posted. Two overlapping runs also can't both
  // pass the check now (the second sees the first's rows or is rolled back).
  let posted = false;
  if (live && !alreadyPosted && lines.length) {
    posted = await prisma.$transaction(
      async (tx) => {
        const dup = await tx.stockAdjustment.findFirst({ where: { outletId, reason: marker }, select: { id: true } });
        if (dup) return false;
        await tx.stockAdjustment.createMany({
          data: lines.map((l) => ({
            outletId,
            productId: l.productId,
            adjustmentType: "USED_NOT_RECORDED" as const,
            quantity: l.quantity,
            reason: marker,
            adjustedById: opts.systemUserId!,
          })),
        });
        for (const l of lines) await decrementCanonicalBalance(tx, outletId, l.productId, l.quantity);
        return true;
      },
      { timeout: 60_000 },
    );
    if (!posted) alreadyPosted = true;
  }

  return {
    outletId,
    outletName,
    date,
    posted,
    alreadyPosted,
    menusSold: soldMenuIds.size,
    menusWithoutRecipe,
    itemsUnmapped,
    productsConsumed: lines.length,
    packagingProducts: packagingUse.size,
    countCutoffProducts: cutoff.size,
    prepExploded: [...prepExploded.entries()].map(([productId, quantity]) => ({
      productId,
      quantity: Math.round(quantity * 10000) / 10000,
    })),
    lines,
  };
}
