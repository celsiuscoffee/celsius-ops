// PURE prep-recipe explosion (no DB imports).
//
// Menus carry PREPPED products on their BOM ("Grilled Chicken", house sauces),
// but when an outlet preps those itself it buys and counts the RAW inputs
// (raw chicken chop, chilli, oil). Depleting only the prepped product left the
// raw stock untouched: at Conezion the system showed 1,146 kg of chicken chop
// against 6 kg on the shelf. For prepped products the outlet makes in-house,
// consumption is pushed down to the raw inputs through ProductRecipe.

export type PrepRecipeLite = {
  yieldQuantity: number;
  items: Array<{ productId: string; quantityUsed: number }>;
};

/**
 * Replace each in-house prepped product in `usage` with its raw inputs, scaled
 * by quantity ÷ yield. Nested prep (a prepped input) is exploded too, up to
 * `maxDepth`; a cycle or a recipe with a non-positive yield leaves the prepped
 * product as is rather than inventing numbers.
 */
export function explodePrep(
  usage: Map<string, number>,
  recipes: Map<string, PrepRecipeLite>,
  inHouse: Set<string>,
  maxDepth = 3,
): { usage: Map<string, number>; exploded: Map<string, number> } {
  const out = new Map<string, number>();
  const exploded = new Map<string, number>();
  const add = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) ?? 0) + v);

  const walk = (productId: string, qty: number, depth: number, path: Set<string>) => {
    const recipe = recipes.get(productId);
    const canExplode =
      inHouse.has(productId) &&
      !!recipe &&
      recipe.yieldQuantity > 0 &&
      recipe.items.length > 0 &&
      depth < maxDepth &&
      !path.has(productId);
    if (!canExplode) {
      add(out, productId, qty);
      return;
    }
    add(exploded, productId, qty);
    const factor = qty / recipe!.yieldQuantity;
    const next = new Set(path).add(productId);
    for (const it of recipe!.items) {
      const q = it.quantityUsed * factor;
      if (q > 0) walk(it.productId, q, depth + 1, next);
    }
  };

  for (const [productId, qty] of usage) {
    if (qty > 0) walk(productId, qty, 0, new Set());
  }
  return { usage: out, exploded };
}
