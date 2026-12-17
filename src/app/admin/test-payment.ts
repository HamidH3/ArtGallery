"use server";

import { SITE_URL } from "@/lib/config";
import { getStripe, isStripeConfigured } from "@/lib/stripe";
import { requireAdmin } from "@/lib/supabase/server";
import { CURRENCY, DELIVERY } from "@/content/prints";

export type TestPaymentResult = { ok: true; url: string } | { ok: false; error: string };

/** The test charge, in pence. Stripe's smallest UK charge is 30p. */
const TEST_AMOUNT = 100;

/**
 * A real £1 payment you can make from the dashboard, to check that live payments, the
 * address form, receipts and order emails all work. Only an admin can start one, and it
 * never appears on the public site. Refund it afterwards in Stripe under Payments.
 */
export async function startTestPayment(): Promise<TestPaymentResult> {
  try {
    await requireAdmin();
    if (!isStripeConfigured) {
      return { ok: false, error: "Stripe isn't connected yet. Add STRIPE_SECRET_KEY in Vercel, redeploy, then try again." };
    }

    const session = await getStripe().checkout.sessions.create({
      mode: "payment",
      allowed_payment_method_types: ["card"],
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: CURRENCY,
            unit_amount: TEST_AMOUNT,
            product_data: {
              name: "HH test payment",
              description: "A test from the dashboard. Not a real order.",
            },
          },
        },
      ],
      // Same address form buyers see, with free delivery so the total stays at £1.
      shipping_address_collection: { allowed_countries: [...DELIVERY.countries] },
      shipping_options: [
        {
          shipping_rate_data: {
            type: "fixed_amount",
            display_name: "Test: no delivery",
            fixed_amount: { amount: 0, currency: CURRENCY },
          },
        },
      ],
      submit_type: "pay",
      metadata: { test_payment: "true" },
      payment_intent_data: {
        description: "Test payment from the dashboard (refund me)",
        metadata: { test_payment: "true" },
      },
      success_url: `${SITE_URL}/purchase/thank-you?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${SITE_URL}/admin/settings`,
    });

    if (!session.url) return { ok: false, error: "Stripe didn't return a payment page. Try again." };
    return { ok: true, url: session.url };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error("[test payment] failed:", message);
    if (/permission|restricted/i.test(message)) {
      return {
        ok: false,
        error: "Your Stripe key isn't allowed to create payments. In Stripe, give the key Write access to Checkout Sessions.",
      };
    }
    if (/sign in|administrator/i.test(message)) return { ok: false, error: message };
    return { ok: false, error: `Stripe said: ${message}` };
  }
}
