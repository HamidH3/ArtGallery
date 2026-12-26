"use client";

import { Lock, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { DELIVERY, formatPrice, PRINT_SIZES, sizeById, type PrintSize } from "@/content/prints";
import { removeFromBasket, removeSlugs, setQuantity, setSize, useBasket, type BasketItem } from "@/lib/shop/basket";
import { checkDetails, EMPTY_DETAILS, type CustomerDetails, type DetailErrors } from "@/lib/shop/rules";
import { startBasketCheckout } from "../checkout-actions";
import { QuantityStepper } from "../PrintPicker";

const DETAILS_KEY = "hh-checkout-details-v1";

/** The basket: change sizes and quantities, then enter delivery details and pay. */
export function BasketView({ enabled }: { enabled: boolean }) {
  const items = useBasket();
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);

  if (!hydrated) return <p className="mt-14 text-center font-display text-[1.3rem] italic text-wall-text/70">Opening your basket…</p>;

  if (!items.length) {
    return (
      <div className="mx-auto mt-14 max-w-[30rem] text-center">
        <p className="text-[1.12rem] leading-[1.7] text-wall-text/80">Your basket is empty.</p>
        <Link href="/purchase" className="closing-door mt-8 font-display text-[1.25rem] italic">
          Browse prints
        </Link>
      </div>
    );
  }

  const subtotal = items.reduce((n, i) => n + (sizeById(i.sizeId)?.price ?? 0) * i.quantity, 0);
  const count = items.reduce((n, i) => n + i.quantity, 0);

  return (
    <div className="mx-auto mt-14 grid max-w-[72rem] gap-14 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-16">
      <section aria-labelledby="basket-items">
        <h2 id="basket-items" className="sr-only">
          Prints in your basket
        </h2>
        <ul className="basket-list">
          {items.map((item) => (
            <BasketRow key={`${item.slug}|${item.sizeId}`} item={item} />
          ))}
        </ul>

        <dl className="basket-totals mt-6">
          <div>
            <dt>
              Subtotal ({count} {count === 1 ? "print" : "prints"})
            </dt>
            <dd>{formatPrice(subtotal)}</dd>
          </div>
          <div>
            <dt>{DELIVERY.label} (once per order)</dt>
            <dd>{formatPrice(DELIVERY.price)}</dd>
          </div>
          <div className="basket-grand">
            <dt>Total</dt>
            <dd>{formatPrice(subtotal + DELIVERY.price)}</dd>
          </div>
        </dl>
        <Link href="/purchase" className="mt-6 inline-block font-display text-[1.1rem] italic text-gold-pale hover:text-ivory">
          Add more prints
        </Link>
      </section>

      <DetailsForm items={items} enabled={enabled} />
    </div>
  );
}

function BasketRow({ item }: { item: BasketItem }) {
  const size = sizeById(item.sizeId);
  const id = useId();
  if (!size) return null;
  return (
    <li className="basket-row">
      <Link href={`/purchase/${item.slug}`} className="basket-thumb" tabIndex={-1} aria-hidden>
        {item.image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={item.image} alt="" loading="lazy" />
        ) : null}
      </Link>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-3">
          <Link href={`/purchase/${item.slug}`} className="font-display text-[1.35rem] leading-tight text-ivory italic hover:text-gold-pale">
            {item.title}
          </Link>
          <button type="button" className="basket-remove" onClick={() => removeFromBasket(item.slug, item.sizeId)} aria-label={`Remove ${item.title}, ${size.label}`}>
            <X size={16} strokeWidth={1.5} aria-hidden />
          </button>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-3">
          <label className="flex items-center gap-2 text-[0.95rem] text-wall-muted" htmlFor={`${id}-size`}>
            Size
            <select
              id={`${id}-size`}
              className="cf-input basket-select"
              value={item.sizeId}
              onChange={(e) => setSize(item.slug, item.sizeId, e.target.value as PrintSize["id"])}
            >
              {PRINT_SIZES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label} ({s.paperName}), {formatPrice(s.price)}
                </option>
              ))}
            </select>
          </label>
          <QuantityStepper value={item.quantity} onChange={(q) => setQuantity(item.slug, item.sizeId, q)} label={`How many of ${item.title}`} />
          <span className="ml-auto font-display text-[1.25rem] text-ivory">{formatPrice(size.price * item.quantity)}</span>
        </div>
      </div>
    </li>
  );
}

const FIELDS: { key: keyof CustomerDetails; label: string; auto: string; type?: string; optional?: boolean; half?: boolean; inputMode?: "email" | "tel" }[] = [
  { key: "name", label: "Full name", auto: "name" },
  { key: "email", label: "Email", auto: "email", type: "email", inputMode: "email" },
  { key: "phone", label: "Phone", auto: "tel", type: "tel", optional: true, inputMode: "tel" },
  { key: "line1", label: "Address line 1", auto: "address-line1" },
  { key: "line2", label: "Address line 2", auto: "address-line2", optional: true },
  { key: "city", label: "Town or city", auto: "address-level2", half: true },
  { key: "postcode", label: "Postcode", auto: "postal-code", half: true },
];

function DetailsForm({ items, enabled }: { items: BasketItem[]; enabled: boolean }) {
  const [details, setDetails] = useState<CustomerDetails>(EMPTY_DETAILS);
  const [errors, setErrors] = useState<DetailErrors>({});
  const [tried, setTried] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const restored = useRef(false);
  const uid = useId();

  // Keep what they typed if they go back from the payment page.
  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    try {
      const saved = JSON.parse(window.sessionStorage.getItem(DETAILS_KEY) ?? "null") as Partial<CustomerDetails> | null;
      if (saved) setDetails((d) => ({ ...d, ...saved }));
    } catch {}
  }, []);

  function update(key: keyof CustomerDetails, value: string) {
    const next = { ...details, [key]: value };
    setDetails(next);
    try {
      window.sessionStorage.setItem(DETAILS_KEY, JSON.stringify(next));
    } catch {}
    if (tried) setErrors(checkDetails(next).errors);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setTried(true);
    setMessage(null);
    const checked = checkDetails(details);
    setErrors(checked.errors);
    if (Object.keys(checked.errors).length) {
      setMessage("Please check the details highlighted below.");
      const first = FIELDS.find((f) => checked.errors[f.key]);
      if (first) document.getElementById(`${uid}-${first.key}`)?.focus();
      return;
    }
    setDetails(checked.details);
    startTransition(async () => {
      try {
        const res = await startBasketCheckout(
          items.map(({ slug, sizeId, quantity }) => ({ slug, sizeId, quantity })),
          checked.details,
        );
        if (res.ok) {
          window.location.assign(res.url);
          return;
        }
        if (res.unavailable?.length) removeSlugs(res.unavailable);
        if (res.fieldErrors) setErrors(res.fieldErrors);
        setMessage(res.error);
      } catch {
        setMessage("The payment page couldn't be opened. Please check your connection and try again.");
      }
    });
  }

  return (
    <section aria-labelledby="delivery-details" className="basket-details">
      <h2 id="delivery-details" className="font-display text-[1.7rem] font-light text-ivory">
        Delivery details
      </h2>
      <p className="mt-2 text-[0.98rem] text-wall-muted">UK addresses only. Your invoice is emailed to you once you&rsquo;ve paid.</p>
      <form onSubmit={submit} noValidate className="mt-6 grid grid-cols-2 gap-x-4 gap-y-5">
        {FIELDS.map((f) => {
          const err = errors[f.key];
          return (
            <div key={f.key} className={f.half ? "col-span-2 sm:col-span-1" : "col-span-2"}>
              <label htmlFor={`${uid}-${f.key}`} className="cf-label">
                {f.label}
                {f.optional ? <span className="ml-1.5 text-[0.9rem] not-italic text-wall-muted">(optional)</span> : null}
              </label>
              <input
                id={`${uid}-${f.key}`}
                className="cf-input mt-2"
                type={f.type ?? "text"}
                inputMode={f.inputMode}
                autoComplete={f.auto}
                value={details[f.key]}
                onChange={(e) => update(f.key, e.target.value)}
                aria-invalid={err ? true : undefined}
                aria-describedby={err ? `${uid}-${f.key}-err` : undefined}
                required={!f.optional}
                maxLength={f.key === "postcode" ? 10 : 120}
              />
              {err ? (
                <p id={`${uid}-${f.key}-err`} className="mt-1.5 text-[0.92rem] text-[#e7b0a0]">
                  {err}
                </p>
              ) : null}
            </div>
          );
        })}
        <p className="col-span-2 -mt-1 text-[0.92rem] text-wall-muted">Country: United Kingdom</p>

        {message ? (
          <p role="alert" className="commission-error col-span-2">
            {message}
          </p>
        ) : null}

        <div className="col-span-2 mt-2">
          {enabled ? (
            <button type="submit" className="closing-door w-full disabled:opacity-70" disabled={pending}>
              <span className="font-display text-[1.35rem] italic">{pending ? "Opening secure payment…" : "Proceed to payment"}</span>
            </button>
          ) : (
            <p className="border border-gold/30 px-5 py-4 text-center font-display text-[1.2rem] italic text-wall-text/80">
              Prints can be bought here very soon.
            </p>
          )}
          <p className="mt-4 flex items-center justify-center gap-2 text-[0.92rem] text-wall-muted">
            <Lock size={14} strokeWidth={1.5} aria-hidden /> Secure payment by Stripe: card or Apple Pay
          </p>
        </div>
      </form>
    </section>
  );
}
