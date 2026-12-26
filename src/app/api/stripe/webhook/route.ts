import type Stripe from "stripe";
import { fulfilCheckoutSession } from "@/lib/shop/orders";
import { getStripe, isStripeConfigured } from "@/lib/stripe";

/**
 * Stripe calls this when a Checkout payment finishes. Set it up in Stripe (Developers →
 * Webhooks) for the event `checkout.session.completed`, pointing at
 * https://www.hhartgallery.website/api/stripe/webhook, and put the signing secret it shows
 * (whsec_…) in Vercel as STRIPE_WEBHOOK_SECRET.
 *
 * Only signed requests from Stripe are acted on. Retries are safe: the order is numbered once
 * and the invoice email is sent once (see fulfilCheckoutSession).
 */
export const maxDuration = 60;

const secret = (process.env.STRIPE_WEBHOOK_SECRET ?? "").trim();

export async function POST(request: Request) {
  if (!isStripeConfigured || !secret) {
    console.error("[webhook] STRIPE_SECRET_KEY or STRIPE_WEBHOOK_SECRET is missing");
    return Response.json({ error: "Webhook not configured" }, { status: 500 });
  }

  const signature = request.headers.get("stripe-signature");
  const payload = await request.text();
  let event: Stripe.Event;
  try {
    event = getStripe().webhooks.constructEvent(payload, signature ?? "", secret);
  } catch (e) {
    console.warn("[webhook] rejected:", e instanceof Error ? e.message : e);
    return Response.json({ error: "Invalid signature" }, { status: 400 });
  }

  if (event.type !== "checkout.session.completed" && event.type !== "checkout.session.async_payment_succeeded") {
    return Response.json({ received: true, ignored: event.type });
  }

  try {
    const result = await fulfilCheckoutSession(event.data.object as Stripe.Checkout.Session);
    console.log(`[webhook] ${event.id} ${event.type}: ${result.status}${"order" in result ? ` (${result.order.invoice_number})` : ""}`);
    return Response.json({ received: true, status: result.status });
  } catch (e) {
    // An error answer makes Stripe try again later (with backoff, for up to three days).
    console.error(`[webhook] ${event.id} failed:`, e instanceof Error ? e.message : e);
    return Response.json({ error: "Order could not be completed yet" }, { status: 500 });
  }
}
