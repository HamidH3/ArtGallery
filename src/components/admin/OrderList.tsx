"use client";

import { Download, Mail, Search, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { deletePastOrder, resendInvoice } from "@/app/admin/actions";
import { formatPrice } from "@/content/prints";
import { customerHref } from "@/lib/shop/customer-links";
import type { Order } from "@/lib/shop/orders";

const dateFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });
const dayFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/London" });

function sizeText(i: Order["items"][number]) {
  if (!i.size_label) return "";
  return i.paper_name ? `${i.size_label} (${i.paper_name})` : i.size_label;
}

/** Print orders: paid ones with their invoices, and checkouts that were started but not paid. */
export function OrderList({ orders }: { orders: Order[] }) {
  const [filter, setFilter] = useState<"paid" | "pending" | "all">("paid");
  const [query, setQuery] = useState("");
  const paidCount = orders.filter((o) => o.status === "paid").length;

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return orders.filter((o) => {
      if (filter !== "all" && o.status !== filter) return false;
      if (!q) return true;
      return [o.invoice_number ?? "", o.customer_name, o.email, o.postcode, ...o.items.map((i) => i.title)].some((v) => v.toLowerCase().includes(q));
    });
  }, [orders, filter, query]);

  if (!orders.length) {
    return <p className="font-display text-[1.35rem] italic text-umber">No orders yet. They&rsquo;ll appear here as soon as someone buys a print.</p>;
  }

  const takings = orders.filter((o) => o.status === "paid").reduce((n, o) => n + o.total, 0);

  return (
    <div>
      <p className="mb-6 text-[1.02rem] text-umber">
        {paidCount} paid {paidCount === 1 ? "order" : "orders"}, {formatPrice(takings)} in total.
      </p>
      <div className="mb-7 flex flex-wrap items-center gap-4">
        <label className="relative min-w-[16rem] flex-1">
          <span className="sr-only">Search by invoice number, name, email, postcode or print</span>
          <Search size={16} strokeWidth={1.6} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-umber" aria-hidden />
          <input className="admin-input pl-9" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by invoice number, name, email or print" />
        </label>
        <label className="flex items-center gap-2 text-[0.98rem] text-umber">
          Show
          <select className="admin-input w-auto" value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)}>
            <option value="paid">Paid orders</option>
            <option value="pending">Unpaid checkouts</option>
            <option value="all">All</option>
          </select>
        </label>
      </div>

      {shown.length ? (
        <ul className="grid gap-6">
          {shown.map((o) => (
            <OrderCard key={o.id} order={o} />
          ))}
        </ul>
      ) : (
        <p className="text-[1.02rem] text-umber">{filter === "pending" ? "No unpaid checkouts." : "No orders match."}</p>
      )}
    </div>
  );
}

export function OrderCard({ order: o, showCustomerLink = true }: { order: Order; showCustomerLink?: boolean }) {
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [confirming, setConfirming] = useState(false);
  const paid = o.status === "paid";
  const manual = o.source === "manual";
  const count = o.items.reduce((n, i) => n + i.quantity, 0);

  function remove() {
    setMessage(null);
    startTransition(async () => {
      const res = await deletePastOrder(o.id);
      if (res.ok) router.refresh();
      else setMessage(res.error);
      setConfirming(false);
    });
  }

  function send() {
    setMessage(null);
    startTransition(async () => {
      const res = await resendInvoice(o.id);
      setMessage(res.ok ? `Invoice emailed to ${o.email}.` : res.error);
    });
  }

  return (
    <li className="commission-card" data-status={paid ? "replied" : "done"}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="font-display text-[1.55rem] leading-none tracking-[0.04em] text-ink">{o.invoice_number ?? "Not paid"}</p>
          <p className="mt-2 text-[0.95rem] text-umber">
            {manual ? dayFormat.format(new Date(o.paid_at ?? o.created_at)) : dateFormat.format(new Date(o.paid_at ?? o.created_at))}
            {manual ? <span className="order-pill">Past order</span> : null}
          </p>
        </div>
        <div className="text-right">
          <p className="font-display text-[1.55rem] leading-none text-ink">{formatPrice(o.total)}</p>
          <p className="mt-2 text-[0.92rem] text-umber">
            {paid ? `Paid${o.payment_method ? ` by ${o.payment_method.toLowerCase()}` : manual ? "" : " by card"}` : "Checkout not completed"}
          </p>
        </div>
      </div>

      <div className="mt-5 grid gap-5 sm:grid-cols-2">
        <div className="text-[1rem] leading-relaxed text-ink">
          <p className="font-semibold">
            {paid && showCustomerLink ? (
              <Link className="admin-link" href={customerHref(o.email)}>
                {o.customer_name}
              </Link>
            ) : (
              o.customer_name
            )}
          </p>
          <p>{o.address_line1}</p>
          {o.address_line2 ? <p>{o.address_line2}</p> : null}
          {o.city || o.postcode ? (
            <p>
              {o.city} {o.postcode}
            </p>
          ) : null}
          <p className="mt-1">
            <a className="text-umber underline decoration-gold/50 underline-offset-4 hover:text-ink" href={`mailto:${encodeURIComponent(o.email)}`}>
              {o.email}
            </a>
          </p>
          {o.phone ? <p className="text-umber">{o.phone}</p> : null}
        </div>
        <div>
          <ul className="space-y-1 text-[1rem] text-ink">
            {o.items.map((i) => (
              <li key={`${i.slug ?? i.title}-${i.size_id ?? i.size_label ?? ""}`} className="flex justify-between gap-3">
                <span>
                  {i.quantity} × {i.title}
                  {sizeText(i) ? <span className="text-umber">, {sizeText(i)}</span> : null}
                </span>
                <span className="whitespace-nowrap">{formatPrice(i.amount)}</span>
              </li>
            ))}
            <li className="flex justify-between gap-3 text-umber">
              <span>Delivery</span>
              <span>{formatPrice(o.delivery)}</span>
            </li>
          </ul>
          <p className="mt-2 text-[0.92rem] text-umber">
            {count} {manual ? (count === 1 ? "item" : "items") : count === 1 ? "print" : "prints"}
          </p>
        </div>
      </div>
      {o.notes ? <p className="mt-4 text-[0.98rem] leading-relaxed whitespace-pre-line text-umber italic">{o.notes}</p> : null}

      {paid ? (
        <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-gold/25 pt-4">
          <a href={`/admin/orders/${o.id}/invoice`} target="_blank" rel="noreferrer" className="admin-button admin-button-secondary inline-flex items-center gap-2">
            <Download size={15} strokeWidth={1.6} aria-hidden /> Invoice PDF
          </a>
          {manual ? (
            confirming ? (
              <>
                <span className="text-[0.95rem] text-ink">Delete this past order?</span>
                <button type="button" className="admin-button admin-button-danger" onClick={remove} disabled={pending}>
                  {pending ? "Deleting…" : "Delete"}
                </button>
                <button type="button" className="admin-button admin-button-quiet" onClick={() => setConfirming(false)} disabled={pending}>
                  Keep it
                </button>
              </>
            ) : (
              <button type="button" className="admin-button admin-button-quiet inline-flex items-center gap-2" onClick={() => setConfirming(true)}>
                <Trash2 size={15} strokeWidth={1.6} aria-hidden /> Delete
              </button>
            )
          ) : (
            <button type="button" className="admin-button admin-button-secondary inline-flex items-center gap-2" onClick={send} disabled={pending}>
              <Mail size={15} strokeWidth={1.6} aria-hidden /> {pending ? "Sending…" : o.email_sent_at ? "Email invoice again" : "Email invoice"}
            </button>
          )}
          <span className="text-[0.92rem] text-umber">
            {message ??
              (manual
                ? o.invoice_path
                  ? "Recorded by hand, with the invoice you sent."
                  : "Recorded by hand. The PDF is made in the HH invoice style."
                : o.email_sent_at
                ? `Invoice emailed ${dateFormat.format(new Date(o.email_sent_at))}.`
                : o.email_error
                  ? `Invoice email failed: ${o.email_error}`
                  : "Invoice email not sent yet.")}
          </span>
        </div>
      ) : null}
    </li>
  );
}
