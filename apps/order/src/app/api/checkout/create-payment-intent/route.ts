import { NextRequest, NextResponse } from "next/server";
import { after } from "next/server";
import Stripe from "stripe";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { earnLoyaltyPoints, deductLoyaltyPoints } from "@/lib/loyalty/points";
import { applyOrderV2Hooks } from "@/lib/loyalty/v2";
import { notifyOrderPreparing } from "@/lib/push/templates";

function getStripe() {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  if (!key) throw new Error("STRIPE_SECRET_KEY env var is not set on this deployment");
  // Vercel cold starts + the SDK's 2x retry on connection error can exceed
  // the function timeout, surfacing as StripeConnectionError to the client.
  // Fail fast (no retries, 8s timeout) and let the client retry once warm.
  return new Stripe(key, {
    apiVersion: "2026-03-25.dahlia",
    maxNetworkRetries: 0,
    timeout: 8000,
  });
}

// App-side method id → Stripe payment_method_types. Pinning this on the
// PaymentIntent makes PaymentSheet show only the picked method's flow:
// e.g. "fpx" tile → bank picker, "grabpay" tile → GrabPay redirect, no
// consolidated sheet. Apple/Google Pay ride card rails so they map to
// ["card"] and surface as wallet buttons inside the card sheet (driven
// by applePay/googlePay flags in initPaymentSheet on the client).
const METHOD_TO_STRIPE_TYPES: Record<string, string[]> = {
  card:       ["card"],
  apple_pay:  ["card"],
  google_pay: ["card"],
  fpx:        ["fpx"],
  grabpay:    ["grabpay"],
};

export async function POST(request: NextRequest) {
  try {
    const { orderId, paymentMethod } = await request.json();

    if (!orderId) {
      return NextResponse.json({ error: "Missing orderId" }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();
    const { data: order, error } = await supabase
      .from("orders")
      .select("id, order_number, total, payment_method, customer_phone")
      .eq("id", orderId)
      .single<{
        id: string;
        order_number: string;
        total: number;
        payment_method: string | null;
        customer_phone: string | null;
      }>();

    if (error || !order) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    // Zero-amount orders (e.g. customer applied a free-drink reward
    // on a single-item cart) — Stripe rejects amounts below its MYR
    // minimum (~RM 2 / 200 sen) with a 500 error. Bypass Stripe
    // entirely in that case: mark the order paid here and run the
    // same earn/deduct hooks the Stripe webhook would have run.
    if (order.total <= 0) {
      const { data: updated } = await supabase
        .from("orders")
        .update({
          status: "preparing",
          payment_provider_ref: `zero-${order.id}`,
        } as Record<string, unknown>)
        .eq("id", order.id)
        .eq("status", "pending")
        .select("loyalty_id, loyalty_points_earned, reward_id, wallet_voucher_id, store_id, created_at")
        .single<{
          loyalty_id: string | null;
          loyalty_points_earned: number;
          reward_id: string | null;
          wallet_voucher_id: string | null;
          store_id: string;
          created_at: string;
        }>();

      // If the order wasn't pending (already advanced by another path)
      // just acknowledge the skip — the client will navigate to the
      // order page either way and it'll show the current status.
      if (updated?.loyalty_id) {
        const outletId = updated.store_id;
        if (updated.loyalty_points_earned > 0) {
          await earnLoyaltyPoints(
            updated.loyalty_id,
            order.id,
            updated.loyalty_points_earned,
            outletId,
          );
        }
        if (updated.reward_id) {
          const ok = await deductLoyaltyPoints(
            updated.loyalty_id,
            updated.reward_id,
            outletId,
          );
          if (!ok) {
            console.error(
              `[loyalty] zero-pay path: FAILED to deduct points for order=${order.id} reward=${updated.reward_id} — RECONCILE MANUALLY`,
            );
          }
        }

        // Rewards v2 — mark wallet voucher redeemed, advance missions,
        // generate mystery drop, pay out referral. The v2 hooks live
        // in a shared helper because the same set runs on the Stripe
        // webhook path too. Run in after() so the 200 to the client
        // doesn't wait on Supabase. The 'preparing' navigation will
        // then see the drop on the order detail screen.
        const loyaltyId = updated.loyalty_id;
        const orderCreatedAt = updated.created_at;
        const walletVoucherId = updated.wallet_voucher_id ?? null;
        after(async () => {
          await applyOrderV2Hooks({
            memberId: loyaltyId,
            orderId: order.id,
            outletId,
            orderCreatedAt,
            walletVoucherId,
          });
        });
      }

      // "Brewing now ☕" push for fully-covered-by-reward orders. These
      // skip Stripe entirely, so without this they got no payment-
      // confirmed push at all — the customer would silently sit on the
      // checkout success animation until the staff KDS marked ready.
      if (updated) {
        after(async () => {
          await notifyOrderPreparing({
            orderId:       order.id,
            orderNumber:   order.order_number,
            customerPhone: order.customer_phone,
          }).catch((e) => console.warn("[push] order_preparing zero-amount", e));
        });
      }

      return NextResponse.json({
        skipPayment: true,
        orderId: order.id,
        status: "preparing",
      });
    }

    const stripe = getStripe();
    const stripeTypes = paymentMethod
      ? METHOD_TO_STRIPE_TYPES[paymentMethod as string]
      : undefined;
    // When the client picks a specific method we pin payment_method_types so
    // PaymentSheet renders that single flow. Falling back to automatic
    // discovery keeps older clients (or unmapped methods) working.
    const paymentIntent = await stripe.paymentIntents.create({
      amount: order.total, // already in sen (smallest currency unit for MYR)
      currency: "myr",
      ...(stripeTypes
        ? { payment_method_types: stripeTypes }
        : { automatic_payment_methods: { enabled: true } }),
      metadata: {
        orderId: order.id,
        orderNumber: order.order_number,
        ...(paymentMethod ? { paymentMethod: String(paymentMethod) } : {}),
      },
    });

    return NextResponse.json({
      clientSecret:    paymentIntent.client_secret,
      paymentIntentId: paymentIntent.id,
      // Sen. The app shows it on the native Apple Pay sheet so the amount
      // the customer approves is the one Stripe charges.
      amount:          paymentIntent.amount,
    });
  } catch (err: unknown) {
    console.error("Create payment intent error:", err);
    const message =
      err instanceof Error ? err.message : "Failed to create payment intent";
    const code =
      typeof err === "object" && err !== null && "code" in err
        ? (err as { code: string }).code
        : undefined;
    const stripeType =
      typeof err === "object" && err !== null && "type" in err
        ? (err as { type: string }).type
        : undefined;
    const keyPrefix = (process.env.STRIPE_SECRET_KEY ?? "").slice(0, 7);
    const keyLen    = (process.env.STRIPE_SECRET_KEY ?? "").length;
    return NextResponse.json(
      { error: message, code, type: stripeType, keyPrefix, keyLen },
      { status: 500 }
    );
  }
}

// GET probe — quick connectivity sanity check from the deployed runtime.
// Pings Stripe's account endpoint with the configured key and reports
// what's actually reachable.
export async function GET() {
  const keyPrefix = (process.env.STRIPE_SECRET_KEY ?? "").slice(0, 7);
  const keyLen    = (process.env.STRIPE_SECRET_KEY ?? "").length;
  try {
    const stripe = getStripe();
    const acct = await stripe.accounts.retrieve();
    return NextResponse.json({
      ok: true,
      keyPrefix,
      keyLen,
      account: acct.id,
      country: acct.country,
      defaultCurrency: acct.default_currency,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    const stripeType =
      typeof err === "object" && err !== null && "type" in err
        ? (err as { type: string }).type
        : undefined;
    return NextResponse.json(
      { ok: false, keyPrefix, keyLen, error: message, type: stripeType },
      { status: 500 }
    );
  }
}
