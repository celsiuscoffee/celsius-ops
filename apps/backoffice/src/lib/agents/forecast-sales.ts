// The sales the Forecaster reads (@celsius/agents forecaster/load.ts): every
// active outlet, and its sales from unified sales, the one place Office joins
// the StoreHub archive, the native POS, pickup and QR orders and Grab. One
// UnifiedSale counts as `units` orders (1 per receipt; see unified-sales.ts
// for the sources that have no receipt count) and `total` net sales.
import type { ForecastSales } from "@celsius/agents/src/forecaster/load";
import { prisma } from "@/lib/prisma";
import { getUnifiedSalesForOutlet } from "@/app/api/sales/_lib/unified-sales";

export function forecastSales(): ForecastSales {
  const sources = new Map<string, Parameters<typeof getUnifiedSalesForOutlet>[0]>();
  return {
    async outlets() {
      const rows = await prisma.outlet.findMany({
        where: { status: "ACTIVE" },
        select: { id: true, name: true, state: true, lat: true, lng: true, storehubId: true, loyaltyOutletId: true, pickupStoreId: true, posNativeCutoverAt: true },
        orderBy: { name: "asc" },
      });
      for (const o of rows) {
        sources.set(o.id, { outletId: o.id, storehubStoreId: o.storehubId, loyaltyOutletId: o.loyaltyOutletId, pickupStoreId: o.pickupStoreId, cutoverAt: o.posNativeCutoverAt });
      }
      return rows.map((o) => ({ id: o.id, name: o.name, state: o.state, lat: o.lat == null ? null : Number(o.lat), lng: o.lng == null ? null : Number(o.lng) }));
    },
    async sales(outletId, from, to) {
      const src = sources.get(outletId);
      if (!src) return [];
      const rows = await getUnifiedSalesForOutlet(src, from, to);
      return rows.map((s) => ({ ts: s.ts, total: s.total, units: s.units }));
    },
  };
}
