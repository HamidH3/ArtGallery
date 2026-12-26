"use server";

import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { TIKTOK_HANDLE } from "@/content/about";
import { CURRENCY, DELIVERY, PAPER, sizeById, sizeCm } from "@/content/prints";
import { SITE_URL } from "@/lib/config";
import { publicImageUrl } from "@/lib/images";
import type { OrderItem } from "@/lib/shop/orders";
import { checkDetails, tidyBasket, type CustomerDetails, type DetailErrors } from "@/lib/shop/rules";
import { getStripe, isStripeConfigured } from "@/lib/stripe";
import { getSecretClient, isSecretKeyConfigured } from "@/lib/supabase/secret";

export type CheckoutResult =
  | { ok: true; url: string }
  | { ok: false; error: string; fieldErrors?: DetailErrors; unavailable?: string[] };

const ORDERS_PER_VISITOR_PER_HOUR = 15;

/**
 * The basket's "Proceed to payment". The browser only says which prints, sizes and how many,
 * plus where to send them: every price comes from prints.ts here on the server, and every
 * painting is checked to still be for sale. A pending order is saved first, then one Stripe
 * Checkout page is opened for the lot. The order becomes paid only when Stripe says so.
 */
export async function startBasketCheckout(basket: unknown, input: Partial<CustomerDetails>): Promise<CheckoutResult> {
  try {
    if (!isStripeConfigured || !isSecretKeyConfigured) {
      return { ok: false, error: `Prints can't be bought just yet. Please message me on TikTok at @${TIKTOK_HANDLE}.` };
    }

    const lines = tidyBasket(basket);
    if (!lines.length) return { ok: false, error: "Your basket is empty." };

    const { details, errors } = checkDetails(input);
    if (Object.keys(errors).length) return { ok: false, error: "Please check the details highlighted below.", fieldErrors: errors };

    const db = getSecretClient();

    // Fresh from the database, not a cached copy, so a painting taken off sale a moment ago can't be bought.
    const slugs = [...new Set(lines.map((l) => l.slug))];
    const { data: works, error: worksError } = await db
      .from("artworks")
      .select("id, slug, title, print_available, is_published, thumbnail_path, image_path")
      .in("slug", slugs);
    if (worksError) throw new Error(worksError.message);
    const bySlug = new Map((works ?? []).map((w) => [w.slug as string, w]));
    const unavailable = slugs.filter((s) => {
      const w = bySlug.get(s);
      return !w || !w.is_published || !w.print_available;
    });
    if (unavailable.length) {
      return {
        ok: false,
        error:
          unavailable.length === 1
            ? "One of the prints in your basket isn't available any more, so it's been taken out."
            : "Some prints in your basket aren't available any more, so they've been taken out.",
        unavailable,
      };
    }

    const items: OrderItem[] = lines.map((l) => {
      const w = bySlug.get(l.slug)!;
      const size = sizeById(l.sizeId)!;
      return {
        artwork_id: w.id as string,
        slug: l.slug,
        title: w.title as string,
        size_id: size.id,
        size_label: size.label,
        paper_name: size.paperName,
        paper_mm: size.paperMm,
        quantity: l.quantity,
        unit_price: size.price,
        amount: size.price * l.quantity,
      };
    });
    const subtotal = items.reduce((n, i) => n + i.amount, 0);
    const delivery = DELIVERY.price;
    const total = subtotal + delivery;

    const h = await headers();
    const ip = (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "").trim();
    const ipHash = ip ? createHash("sha256").update(`hh-orders:${ip}`).digest("hex").slice(0, 32) : null;
    if (ipHash) {
      const { count } = await db
        .from("orders")
        .select("id", { count: "exact", head: true })
        .eq("ip_hash", ipHash)
        .gte("created_at", new Date(Date.now() - 3600_000).toISOString());
      if ((count ?? 0) >= ORDERS_PER_VISITOR_PER_HOUR) {
        return { ok: false, error: "Too many checkouts were started from here in the last hour. Please try again a little later." };
      }
    }

    const { data: order, error: orderError } = await db
      .from("orders")
      .insert({
        customer_name: details.name,
        email: details.email,
        phone: details.phone || null,
        address_line1: details.line1,
        address_line2: details.line2 || null,
        city: details.city,
        postcode: details.postcode,
        country: "GB",
        items,
        subtotal,
        delivery,
        total,
        currency: CURRENCY,
        ip_hash: ipHash,
      })
      .select("id")
      .single();
    if (orderError || !order) throw new Error(orderError?.message ?? "order not saved");

    const session = await getStripe().checkout.sessions.create({
      mode: "payment",
      // Cards, plus Apple Pay on Apple devices (Apple Pay runs on the card network).
      allowed_payment_method_types: ["card"],
      customer_email: details.email,
      client_reference_id: order.id,
      line_items: items.map((i) => {
        const w = bySlug.get(i.slug!)!;
        const image = publicImageUrl((w.thumbnail_path as string | null) || (w.image_path as string));
        return {
          quantity: i.quantity,
          price_data: {
            currency: CURRENCY,
            unit_amount: i.unit_price,
            product_data: {
              name: `${i.title}: ${i.size_label} print (${i.paper_name})`,
              description: `${PAPER}, ${sizeCm(sizeById(i.size_id!)!)}`,
              ...(image.startsWith("https://") ? { images: [image] } : {}),
            },
          },
        };
      }),
      shipping_options: [
        {
          shipping_rate_data: {
            type: "fixed_amount",
            display_name: DELIVERY.label,
            fixed_amount: { amount: delivery, currency: CURRENCY },
            delivery_estimate: {
              minimum: { unit: "business_day", value: DELIVERY.minDays },
              maximum: { unit: "business_day", value: DELIVERY.maxDays },
            },
          },
        },
      ],
      submit_type: "pay",
      custom_text: {
        submit: { message: `Delivering to ${details.name}, ${details.postcode}. Prints are made to order and posted within 5 working days.` },
      },
      metadata: { order_id: order.id },
      payment_intent_data: {
        description: `Print order for ${details.name}`,
        metadata: { order_id: order.id },
      },
      success_url: `${SITE_URL}/purchase/thank-you?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${SITE_URL}/purchase/basket`,
    });

    await db.from("orders").update({ stripe_session_id: session.id }).eq("id", order.id);

    if (!session.url) return { ok: false, error: "The payment page couldn't be opened. Please try again." };
    return { ok: true, url: session.url };
  } catch (e) {
    console.error("[checkout] failed:", e instanceof Error ? e.message : e);
    return { ok: false, error: "The payment page couldn't be opened. Please try again in a moment." };
  }
}
