# Consumption engine cutover: every sale takes stock off

Status: **prepared, NOT applied.** Needs the owner's go (CLAUDE.md hard rule 6:
production database change).

## Why
The Conezion audit (Dec 2026) found only ~61% of recipe usage ever came off
stock. The POS trigger `pos_apply_item_stock` depletes POS counter sales only,
and only unconditional recipe rows. It skips:
- customer-app orders (table-QR dine-in and pickup, 12–20% of demand),
- modifier rows (Iced/Hot doses, oat milk, extra shot),
- packaging (cups, lids, straws, Grab bags live in `PackagingRule`, not the BOM),
- prepped items made in-house (menus carry "Grilled Chicken"; the outlet buys
  and counts raw chicken chop, so raw stock never moved: 1,146 kg in the system
  vs 6 kg on the shelf).

The consumption engine (`lib/inventory/consumption-post.ts`, daily cron
`/api/cron/consumption-post`) now covers all four. It has run in shadow since
Aug 2026, writing `consumption_shadow_runs`.

## Validation (Conezion, 19 Jul–1 Dec 2026, read-only)
Share of actual usage (RM177k) explained: old trigger 53.7%, engine 79.5%.
Blockers found and their status:
- Crispy Prawn prep recipe yields 31 "pieces" but the menu uses grams, so the
  engine takes out 731 kg of prawns vs 123 kg used (~RM17.7k false usage).
  **Data fix needed before cutover**, with dried chilli's prep recipe.
- Sales before a same-day stock count were deducted again by the nightly post.
  **Fixed:** usage of a product is skipped for sales at or before the moment it
  was counted (item countedAt, else finalize time).
- One small transfer of a prepped item turned off raw-input depletion for 90
  days. **Fixed:** a prepped item counts as bought-in only when 30 days of
  deliveries cover at least half of 30 days of sales use.
- Beans over-deplete because bean purchases are missing from the records, not
  an engine fault: item lines on bills and a clean count fix it.

## Cutover (same day, in this order)
1. Merge the PR and let it deploy. Run the cron once in shadow for yesterday
   and compare `consumption_shadow_runs.lines` with the last daily counts.
2. Neutralise the trigger's work (reversible: re-apply
   `supabase/migrations/105_pos_stock_trigger_ignore_modifier_rows.sql`):

   ```sql
   CREATE OR REPLACE FUNCTION public.pos_apply_item_stock(
     p_product_id text, p_product_name text, p_outlet_ref text, p_quantity integer)
    RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
   AS $function$
   begin
     -- Retired: the consumption engine depletes stock for every channel.
     return;
   end;
   $function$;
   ```
3. Set `CONSUMPTION_ENGINE_ENABLED=true` on the `celsius-backoffice` Vercel
   project (production) and redeploy.
4. Do a full count at each outlet so balances start from the shelf, not from
   months of drift. From then on: receipts add, sales/wastage/transfers take off,
   counts true up.

Running step 3 without step 2 double-deducts POS sales. Running step 2 without
step 3 stops all sales depletion. Do both together.

## Rollback
Set `CONSUMPTION_ENGINE_ENABLED=false`, re-apply migration 105. Posted days
carry `StockAdjustment.reason = 'auto-consumption:YYYY-MM-DD'` and can be
reversed per day.
