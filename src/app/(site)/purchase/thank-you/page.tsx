import type { Metadata } from "next";
import Link from "next/link";
import { after, connection } from "next/server";
import { Suspense } from "react";
import { ClearBasket } from "@/components/site/ClearBasket";
import { Lozenge } from "@/components/site/Ornaments";
import { TIKTOK_HANDLE } from "@/content/about";
import { DELIVERY, formatPrice } from "@/content/prints";
import { fulfilCheckoutSession, getOrder, type Order } from "@/lib/shop/orders";
import { getStripe, isStripeConfigured } from "@/lib/stripe";
import { isSecretKeyConfigured } from "@/lib/supabase/secret";

export const metadata: Metadata = {
  title: "Thank you",
  robots: { index: false, follow: false },
};

export default function ThankYouPage({ searchParams }: PageProps<"/purchase/thank-you">) {
  return (
    <div className="flex min-h-svh items-center justify-center px-6 pt-[var(--nav-h)] pb-24">
      <div className="w-full max-w-[36rem] text-center">
        <Lozenge className="mx-auto text-gold-light/75" />
        <Suspense fallback={<p className="mt-8 font-display text-[1.4rem] italic text-wall-text/80">Confirming your order…</p>}>
          <Confirmation searchParams={searchParams} />
        </Suspense>
        <div className="mt-12 flex flex-wrap justify-center gap-x-10 gap-y-3 font-display text-[1.15rem] italic text-gold-pale">
          <Link href="/" className="hover:text-ivory">
            Back to the gallery
          </Link>
          <Link href="/purchase" className="hover:text-ivory">
            More prints
          </Link>
        </div>
      </div>
    </div>
  );
}

/** Reads the finished payment back from Stripe, so the page only says "paid" when it really is. */
async function Confirmation({ searchParams }: { searchParams: PageProps<"/purchase/thank-you">["searchParams"] }) {
  const raw = (await searchParams).session_id;
  // Always per request: this reads the payment from Stripe, which also uses the current time.
  await connection();
  const sessionId = typeof raw === "string" && /^cs_(live|test)_[A-Za-z0-9]+$/.test(raw) ? raw : null;

  let paid = false;
  let email: string | null = null;
  let item: string | null = null;
  let isTest = false;
  let order: Order | null = null;
  if (sessionId && isStripeConfigured) {
    try {
      const session = await getStripe().checkout.sessions.retrieve(sessionId, { expand: ["line_items"] });
      paid = session.payment_status === "paid";
      email = session.customer_details?.email ?? null;
      item = session.line_items?.data[0]?.description ?? null;
      isTest = session.metadata?.test_payment === "true";
      const orderId = session.metadata?.order_id;
      if (paid && orderId && isSecretKeyConfigured) {
        order = await getOrder(orderId);
        // The webhook normally does this first; if it hasn't yet, this makes sure the invoice
        // still goes out. Both paths are safe to run together: it is only ever sent once.
        after(async () => {
          try {
            await fulfilCheckoutSession(session);
          } catch (e) {
            console.error("[thank-you] back-up fulfilment failed:", e instanceof Error ? e.message : e);
          }
        });
      }
    } catch {
      paid = false;
    }
  }

  if (!paid) {
    return (
      <>
        <h1 className="mt-8 font-display text-[2.4rem] leading-tight font-light text-ivory">We couldn&rsquo;t find that order</h1>
        <p className="mt-5 text-[1.08rem] leading-[1.7] text-wall-text/80">
          If you&rsquo;ve just paid, your receipt email is the confirmation. If something looks wrong, message me on TikTok at @{TIKTOK_HANDLE}.
        </p>
      </>
    );
  }

  if (isTest) {
    return (
      <>
        <h1 className="mt-8 font-display text-[2.8rem] leading-tight font-light text-ivory">Test payment received</h1>
        <p className="mt-6 text-[1.1rem] leading-[1.7] text-wall-text/85">
          The £1 went through. {email ? <>The receipt goes to {email} (if receipts are turned on in Stripe). </> : null}Refund it in
          Stripe under Payments.
        </p>
      </>
    );
  }

  if (order) return <OrderSummary order={order} />;

  return (
    <>
      <h1 className="mt-8 font-display text-[2.8rem] leading-tight font-light text-ivory">Thank you</h1>
      {item ? <p className="mt-4 font-display text-[1.3rem] italic text-gold-pale">{item}</p> : null}
      <p className="mt-6 text-[1.1rem] leading-[1.7] text-wall-text/85">
        Your order is confirmed. {email ? <>A receipt is on its way to {email}. </> : null}Your print is made to order and posted
        within 5 working days.
      </p>
    </>
  );
}

function OrderSummary({ order }: { order: Order }) {
  const first = order.customer_name.split(" ")[0];
  return (
    <>
      <ClearBasket />
      <h1 className="mt-8 font-display text-[2.8rem] leading-tight font-light text-ivory">Thank you, {first}</h1>
      <p className="mt-5 text-[1.1rem] leading-[1.7] text-wall-text/85">
        Your order is confirmed. Your invoice is on its way to <span className="text-gold-pale">{order.email}</span>.
      </p>

      <table className="order-table mt-9 w-full text-left">
        <caption className="sr-only">Your order</caption>
        <thead>
          <tr>
            <th scope="col">Print</th>
            <th scope="col">Size</th>
            <th scope="col" className="text-right">
              Qty
            </th>
            <th scope="col" className="text-right">
              Amount
            </th>
          </tr>
        </thead>
        <tbody>
          {order.items.map((i) => (
            <tr key={`${i.slug}-${i.size_id}`}>
              <td className="font-display text-[1.12rem] text-ivory italic">{i.title}</td>
              <td>
                {i.size_label} ({i.paper_name})
              </td>
              <td className="text-right">{i.quantity}</td>
              <td className="text-right">{formatPrice(i.amount)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={3}>{DELIVERY.label}</td>
            <td className="text-right">{formatPrice(order.delivery)}</td>
          </tr>
          <tr className="order-total">
            <td colSpan={3}>Total paid</td>
            <td className="text-right">{formatPrice(order.total)}</td>
          </tr>
        </tfoot>
      </table>

      <p className="mt-7 text-[1rem] leading-[1.7] text-wall-text/75">
        Delivering to {[order.address_line1, order.address_line2, order.city, order.postcode].filter(Boolean).join(", ")}.
        <br />
        Each print is made to order and posted within 5 working days by tracked delivery.
      </p>
      {order.invoice_number ? <p className="mt-3 text-[0.95rem] text-wall-muted">Invoice {order.invoice_number}</p> : null}
    </>
  );
}
