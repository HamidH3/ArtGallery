"use client";

import { Plus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { recordPastOrder } from "@/app/admin/actions";
import { formatPrice } from "@/content/prints";
import { customerHref } from "@/lib/shop/customer-links";
import { Field, Notice, TextArea, TextInput } from "./ui";

interface Row {
  id: number;
  title: string;
  size: string;
  quantity: string;
  unitPrice: string;
}

const toPence = (v: string) => {
  const t = v.replace(/[£,\s]/g, "");
  return /^\d+(\.\d{1,2})?$/.test(t) ? Math.round(Number(t) * 100) : 0;
};

let nextId = 1;
const emptyRow = (): Row => ({ id: nextId++, title: "", size: "", quantity: "1", unitPrice: "" });

/** The form for an order paid outside the website, such as an invoice sent by hand. */
export function PastOrderForm() {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [rows, setRows] = useState<Row[]>(() => [emptyRow()]);
  const [delivery, setDelivery] = useState("0");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const subtotal = rows.reduce((n, r) => n + toPence(r.unitPrice) * (Math.floor(Number(r.quantity)) || 0), 0);
  const total = subtotal + toPence(delivery);

  function update(id: number, change: Partial<Row>) {
    setRows((list) => list.map((r) => (r.id === id ? { ...r, ...change } : r)));
  }

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    data.set("items", JSON.stringify(rows.map(({ title, size, quantity, unitPrice }) => ({ title, size, quantity: Number(quantity), unitPrice }))));
    setMessage(null);
    startTransition(async () => {
      const res = await recordPastOrder(data);
      if (res.ok) {
        router.push(customerHref(res.customer));
        router.refresh();
        return;
      }
      setErrors(res.fieldErrors ?? {});
      setMessage(res.error);
      const first = res.fieldErrors && Object.keys(res.fieldErrors)[0];
      if (first) formRef.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
    });
  }

  const err = (k: string) => errors[k] ?? null;

  return (
    <form
      ref={formRef}
      onSubmit={submit}
      onInput={(e) => {
        const name = (e.target as HTMLInputElement).name;
        if (name && errors[name]) setErrors(({ [name]: _gone, ...rest }) => rest);
      }}
      noValidate
      className="grid max-w-[56rem] gap-8"
    >
      <section className="admin-panel">
        <h2 className="admin-panel-title">Invoice</h2>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Invoice number" htmlFor="po-invoice" error={err("invoice_number")} hint="As it appears on the invoice you sent.">
            <TextInput id="po-invoice" name="invoice_number" placeholder="INV-2026-001" autoComplete="off" aria-invalid={Boolean(err("invoice_number"))} />
          </Field>
          <Field label="Date" htmlFor="po-date" error={err("date")}>
            <TextInput id="po-date" name="date" type="date" aria-invalid={Boolean(err("date"))} />
          </Field>
          <Field label="Paid by" htmlFor="po-paid" optional hint="For example bank transfer, cash or PayPal.">
            <TextInput id="po-paid" name="payment_method" placeholder="Bank transfer" />
          </Field>
          <Field label="Invoice PDF" htmlFor="po-pdf" optional error={err("pdf")} hint="Attach the invoice you sent to keep the exact copy. Without it, one is made in the HH invoice style.">
            <input id="po-pdf" name="pdf" type="file" accept="application/pdf" className="admin-input py-2 text-[0.98rem]" aria-invalid={Boolean(err("pdf"))} />
          </Field>
        </div>
      </section>

      <section className="admin-panel">
        <h2 className="admin-panel-title">Customer</h2>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Full name" htmlFor="po-name" error={err("name")}>
            <TextInput id="po-name" name="name" autoComplete="off" aria-invalid={Boolean(err("name"))} />
          </Field>
          <Field label="Email" htmlFor="po-email" error={err("email")} hint="Orders with the same email address are grouped as one customer.">
            <TextInput id="po-email" name="email" type="email" autoComplete="off" aria-invalid={Boolean(err("email"))} />
          </Field>
          <Field label="Phone" htmlFor="po-phone" optional>
            <TextInput id="po-phone" name="phone" type="tel" autoComplete="off" />
          </Field>
          <div className="hidden sm:block" />
          <Field label="Address line 1" htmlFor="po-line1" optional>
            <TextInput id="po-line1" name="line1" autoComplete="off" />
          </Field>
          <Field label="Address line 2" htmlFor="po-line2" optional>
            <TextInput id="po-line2" name="line2" autoComplete="off" />
          </Field>
          <Field label="Town or city" htmlFor="po-city" optional>
            <TextInput id="po-city" name="city" autoComplete="off" />
          </Field>
          <Field label="Postcode" htmlFor="po-postcode" optional>
            <TextInput id="po-postcode" name="postcode" autoComplete="off" className="uppercase" />
          </Field>
        </div>
      </section>

      <section className="admin-panel">
        <h2 className="admin-panel-title">What they bought</h2>
        <div className="past-items">
          <div className="past-item past-item-head" aria-hidden>
            <span>Description</span>
            <span>Size</span>
            <span>Qty</span>
            <span>Unit price (£)</span>
            <span />
          </div>
          {rows.map((r, n) => (
            <div key={r.id} className="past-item">
              <label>
                <span className="sr-only">Item {n + 1} description</span>
                <TextInput name={n === 0 ? "items" : undefined} value={r.title} onChange={(e) => update(r.id, { title: e.target.value })} placeholder="Window to the Valley, print" />
              </label>
              <label>
                <span className="sr-only">Item {n + 1} size</span>
                <TextInput value={r.size} onChange={(e) => update(r.id, { size: e.target.value })} placeholder="A3" />
              </label>
              <label>
                <span className="sr-only">Item {n + 1} quantity</span>
                <TextInput type="number" min={1} max={999} inputMode="numeric" value={r.quantity} onChange={(e) => update(r.id, { quantity: e.target.value })} />
              </label>
              <label>
                <span className="sr-only">Item {n + 1} unit price in pounds</span>
                <TextInput inputMode="decimal" value={r.unitPrice} onChange={(e) => update(r.id, { unitPrice: e.target.value })} placeholder="45.00" />
              </label>
              <button
                type="button"
                className="admin-button admin-button-quiet px-2"
                onClick={() => setRows((list) => (list.length > 1 ? list.filter((x) => x.id !== r.id) : [emptyRow()]))}
                aria-label={`Remove item ${n + 1}`}
              >
                <X size={16} strokeWidth={1.6} aria-hidden />
              </button>
            </div>
          ))}
        </div>
        {err("items") ? (
          <p className="admin-error mt-3" role="alert">
            {err("items")}
          </p>
        ) : null}
        <button type="button" className="admin-button admin-button-secondary mt-4 inline-flex items-center gap-2" onClick={() => setRows((list) => [...list, emptyRow()])}>
          <Plus size={15} strokeWidth={1.6} aria-hidden /> Add another item
        </button>

        <div className="mt-7 grid gap-5 border-t border-gold/25 pt-6 sm:grid-cols-[minmax(0,14rem)_1fr] sm:items-end">
          <Field label="Delivery (£)" htmlFor="po-delivery" error={err("delivery")}>
            <TextInput id="po-delivery" name="delivery" inputMode="decimal" value={delivery} onChange={(e) => setDelivery(e.target.value)} aria-invalid={Boolean(err("delivery"))} />
          </Field>
          <dl className="grid gap-1 text-[1.02rem] sm:text-right">
            <div className="flex justify-between gap-6 sm:justify-end">
              <dt className="text-umber">Subtotal</dt>
              <dd className="min-w-[6rem]">{formatPrice(subtotal)}</dd>
            </div>
            <div className="flex justify-between gap-6 sm:justify-end">
              <dt className="text-umber">Total paid</dt>
              <dd className="min-w-[6rem] font-display text-[1.4rem] text-ink">{formatPrice(total)}</dd>
            </div>
          </dl>
        </div>
      </section>

      <section className="admin-panel">
        <Field label="Notes" htmlFor="po-notes" optional hint="Only you see these.">
          <TextArea id="po-notes" name="notes" rows={3} />
        </Field>
      </section>

      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" className="admin-button admin-button-primary" disabled={pending}>
          {pending ? "Saving…" : "Save past order"}
        </button>
        {message ? <Notice tone="error">{message}</Notice> : null}
      </div>
    </form>
  );
}
