import "server-only";
import type Stripe from "stripe";
import { COMMISSIONS_EMAIL } from "@/content/commissions";
import { sendMail } from "@/lib/mail";
import { getSecretClient } from "@/lib/supabase/secret";

export interface OrderItem {
  /** Website orders only. */
  artwork_id?: string;
  slug?: string;
  title: string;
  /** Website orders: small, medium or large. Past orders typed in by hand leave it out. */
  size_id?: "small" | "medium" | "large";
  /** "Medium", or any size text on a past order ("40 × 50 cm canvas"). */
  size_label?: string;
  paper_name?: string;
  paper_mm?: [number, number];
  /** The small grey line under the title on the invoice, for past orders. */
  details?: string;
  quantity: number;
  /** Pence. */
  unit_price: number;
  amount: number;
}

export interface Order {
  id: string;
  status: "pending" | "paid" | "cancelled";
  customer_name: string;
  email: string;
  phone: string | null;
  address_line1: string;
  address_line2: string | null;
  city: string;
  postcode: string;
  country: string;
  items: OrderItem[];
  subtotal: number;
  delivery: number;
  total: number;
  currency: string;
  stripe_session_id: string | null;
  stripe_payment_intent: string | null;
  invoice_number: string | null;
  paid_at: string | null;
  invoice_path: string | null;
  email_claimed_at: string | null;
  email_sent_at: string | null;
  email_error: string | null;
  source: "shop" | "manual";
  payment_method: string | null;
  notes: string | null;
  created_at: string;
}

/** Orders and invoices are sent from the site's own (Resend-verified) domain. */
const ORDERS_FROM = (process.env.ORDERS_FROM || "HH Art Gallery <orders@hhartgallery.website>").trim();

/** How long one attempt at sending the invoice may hold the claim before another can retry. */
const CLAIM_MINUTES = 5;

export async function getOrder(id: string): Promise<Order | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data } = await getSecretClient().from("orders").select("*").eq("id", id).maybeSingle();
  return (data as Order | null) ?? null;
}

export type FulfilResult =
  | { status: "sent" | "already-sent" | "in-progress"; order: Order }
  | { status: "not-paid" | "not-an-order" | "mismatch" };

/**
 * Called when Stripe confirms a Checkout payment (from the webhook, and again from the
 * thank-you page as a back-up). Safe to call any number of times:
 *  1. the order is marked paid and numbered once (mark_order_paid locks the row), and
 *  2. the invoice email is claimed by one call at a time and never sent again once sent.
 * Throws if sending fails, so the webhook answers with an error and Stripe tries again.
 */
export async function fulfilCheckoutSession(session: Stripe.Checkout.Session): Promise<FulfilResult> {
  if (session.payment_status !== "paid") return { status: "not-paid" };
  const orderId = session.metadata?.order_id || session.client_reference_id;
  if (!orderId) return { status: "not-an-order" }; // e.g. the dashboard's £1 test payment
  const order = await getOrder(orderId);
  if (!order) return { status: "not-an-order" };

  if (session.amount_total !== order.total || (session.currency ?? "").toLowerCase() !== order.currency) {
    console.error(`[orders] ${order.id}: Stripe charged ${session.amount_total} ${session.currency}, expected ${order.total} ${order.currency}`);
    return { status: "mismatch" };
  }
  if (order.stripe_session_id && order.stripe_session_id !== session.id) {
    console.error(`[orders] ${order.id}: session ${session.id} doesn't match ${order.stripe_session_id}`);
    return { status: "mismatch" };
  }

  const paymentIntent = typeof session.payment_intent === "string" ? session.payment_intent : (session.payment_intent?.id ?? null);
  const { data: paid, error } = await getSecretClient().rpc("mark_order_paid", {
    p_order: order.id,
    p_session: session.id,
    p_payment_intent: paymentIntent,
  });
  if (error || !paid) throw new Error(`Could not mark order ${order.id} paid: ${error?.message}`);

  return sendInvoiceEmail(paid as Order);
}

/**
 * Makes the invoice PDF, keeps a copy for the dashboard, and emails it to the customer
 * (BCC the gallery). Only one call can hold the claim; once sent, it is never sent again
 * unless the dashboard asks with `resend`.
 */
export async function sendInvoiceEmail(order: Order, opts: { resend?: boolean } = {}): Promise<FulfilResult> {
  if (order.status !== "paid" || !order.invoice_number) return { status: "not-paid" };
  const db = getSecretClient();
  const now = new Date();

  // One caller at a time: the database hands the row to exactly one claimant (see claim_invoice_email).
  const { data: claimed, error: claimError } = await db.rpc("claim_invoice_email", {
    p_order: order.id,
    p_resend: Boolean(opts.resend),
    p_stale_minutes: CLAIM_MINUTES,
  });
  if (claimError) throw new Error(`Could not claim invoice email for ${order.id}: ${claimError.message}`);
  if (!Array.isArray(claimed) || !claimed.length) {
    const fresh = (await getOrder(order.id)) ?? order;
    return { status: fresh.email_sent_at ? "already-sent" : "in-progress", order: fresh };
  }
  const current = claimed[0] as Order;

  try {
    const { renderInvoicePdf } = await import("./invoice-pdf");
    const { buildInvoiceEmail } = await import("./invoice-email");
    const pdf = await renderInvoicePdf(current);
    const path = `${current.invoice_number}.pdf`;
    const { error: uploadError } = await db.storage.from("invoices").upload(path, pdf, { contentType: "application/pdf", upsert: true });
    if (uploadError) console.error(`[orders] invoice ${path} not stored:`, uploadError.message);

    const email = buildInvoiceEmail(current);
    await sendMail({
      from: ORDERS_FROM,
      to: current.email,
      bcc: COMMISSIONS_EMAIL,
      replyTo: COMMISSIONS_EMAIL,
      subject: email.subject,
      text: email.text,
      html: email.html,
      attachments: [{ filename: `Invoice ${current.invoice_number}.pdf`, content: pdf, contentType: "application/pdf" }],
      // A resend from the dashboard is a new email on purpose; anything else is the one invoice email.
      idempotencyKey: opts.resend ? `invoice-${current.id}-${now.getTime()}` : `invoice-${current.id}`,
    });

    const { data: done } = await db
      .from("orders")
      .update({ email_sent_at: new Date().toISOString(), email_claimed_at: null, invoice_path: uploadError ? current.invoice_path : path })
      .eq("id", current.id)
      .select("*")
      .single();
    return { status: "sent", order: (done as Order) ?? current };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    await db.from("orders").update({ email_claimed_at: null, email_error: message.slice(0, 500) }).eq("id", current.id);
    throw new Error(`Invoice email for ${current.invoice_number} failed: ${message}`);
  }
}
