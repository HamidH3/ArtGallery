"use client";

import { Check, Lock, Minus, Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { DELIVERY, formatPrice, MAX_QUANTITY, PRINT_SIZES, type PrintSize } from "@/content/prints";
import { addToBasket } from "@/lib/shop/basket";

/** Choose a size and how many, then add them to the basket. */
export function PrintPicker({
  slug,
  title,
  image,
  width,
  height,
  enabled,
}: {
  slug: string;
  title: string;
  image: string | null;
  width: number;
  height: number;
  enabled: boolean;
}) {
  const [sizeId, setSizeId] = useState<PrintSize["id"]>("medium");
  const [quantity, setQuantity] = useState(1);
  const [added, setAdded] = useState<string | null>(null);
  const size = PRINT_SIZES.find((s) => s.id === sizeId)!;
  const landscape = width > height;

  function add() {
    addToBasket({ slug, sizeId, title, image }, quantity);
    setAdded(`${quantity} × ${size.label} (${size.paperName})`);
    setQuantity(1);
  }

  return (
    <div className="mt-9">
      <fieldset>
        <legend className="font-display text-[1.25rem] text-ivory">Choose a size</legend>
        <div className="mt-4 grid grid-cols-3 gap-3">
          {PRINT_SIZES.map((s) => {
            const [a, b] = s.paperMm;
            const [pw, ph] = landscape ? [b, a] : [a, b];
            const checked = s.id === sizeId;
            return (
              <label key={s.id} className="print-size" data-checked={checked || undefined}>
                <input
                  type="radio"
                  name="size"
                  value={s.id}
                  checked={checked}
                  onChange={() => {
                    setSizeId(s.id);
                    setAdded(null);
                  }}
                  className="sr-only"
                />
                {/* the paper, drawn to scale against the other sizes, with the painting on it */}
                <span className="flex h-[7.6rem] items-end justify-center" aria-hidden>
                  <span className="print-paper" style={{ width: `${pw * 0.18}px`, height: `${ph * 0.18}px` }}>
                    <span className="print-paper-image" style={{ aspectRatio: `${width} / ${height}` }} />
                  </span>
                </span>
                <span className="mt-3 block font-display text-[1.2rem] text-ivory">{s.label}</span>
                <span className="block text-[0.86rem] leading-snug text-wall-muted">
                  {s.paperName}, {Math.round(a / 10)} × {Math.round(b / 10)} cm
                </span>
                <span className="mt-1.5 block text-[1.02rem] text-gold-pale">{formatPrice(s.price)}</span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <div className="mt-8 flex items-center justify-between gap-4 border-t border-gold/20 pt-6">
        <span className="font-display text-[1.2rem] text-ivory" id={`qty-${slug}`}>
          How many
        </span>
        <QuantityStepper value={quantity} onChange={(q) => (setQuantity(q), setAdded(null))} labelledBy={`qty-${slug}`} />
      </div>
      <div className="mt-5 flex items-baseline justify-between text-[1rem] text-wall-text/80">
        <span>
          {quantity} × {size.label} print, {size.paperName}
        </span>
        <span className="font-display text-[1.35rem] text-ivory">{formatPrice(size.price * quantity)}</span>
      </div>
      <p className="mt-1 text-[0.92rem] text-wall-muted">
        {DELIVERY.label}, {formatPrice(DELIVERY.price)}, is added once per order, however many prints you buy.
      </p>

      {enabled ? (
        <button type="button" onClick={add} className="closing-door mt-8 w-full">
          <span className="font-display text-[1.35rem] italic">Add to basket</span>
        </button>
      ) : (
        <p className="mt-8 border border-gold/30 px-5 py-4 text-center font-display text-[1.2rem] italic text-wall-text/80">
          Prints can be bought here very soon.
        </p>
      )}

      <div aria-live="polite">
        {added ? (
          <p className="basket-added mt-4 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[1rem] text-wall-text/90">
            <Check size={16} strokeWidth={1.8} className="text-gold-pale" aria-hidden />
            <span>Added {added} to your basket.</span>
            <Link href="/purchase/basket" className="font-display text-[1.1rem] italic text-gold-pale underline decoration-gold/40 underline-offset-4 hover:text-ivory">
              View basket
            </Link>
          </p>
        ) : null}
      </div>

      <p className="mt-5 flex items-center justify-center gap-2 text-[0.92rem] text-wall-muted">
        <Lock size={14} strokeWidth={1.5} aria-hidden /> Secure payment by Stripe: card or Apple Pay
      </p>
    </div>
  );
}

/** − 1 + , from 1 to the most allowed. */
export function QuantityStepper({
  value,
  onChange,
  labelledBy,
  label,
}: {
  value: number;
  onChange: (q: number) => void;
  labelledBy?: string;
  label?: string;
}) {
  return (
    <div className="qty-stepper" role="group" aria-labelledby={labelledBy} aria-label={labelledBy ? undefined : label}>
      <button type="button" onClick={() => onChange(Math.max(1, value - 1))} disabled={value <= 1} aria-label="One fewer">
        <Minus size={15} strokeWidth={1.6} aria-hidden />
      </button>
      <output aria-live="polite">{value}</output>
      <button type="button" onClick={() => onChange(Math.min(MAX_QUANTITY, value + 1))} disabled={value >= MAX_QUANTITY} aria-label="One more">
        <Plus size={15} strokeWidth={1.6} aria-hidden />
      </button>
    </div>
  );
}
