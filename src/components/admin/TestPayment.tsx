"use client";

import { useState } from "react";
import { startTestPayment } from "@/app/admin/test-payment";
import { Button, Notice } from "./ui";

/** Dashboard-only button that opens a real £1 Stripe payment, for checking the shop end to end. */
export function TestPayment() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    setBusy(true);
    setError(null);
    const res = await startTestPayment();
    if (!res.ok) {
      setBusy(false);
      setError(res.error);
      return;
    }
    window.location.assign(res.url);
  }

  return (
    <section className="admin-panel mt-10">
      <h2 className="admin-panel-title">Test the shop with £1</h2>
      <div className="max-w-[40rem] space-y-3 text-[1.02rem] leading-relaxed text-umber">
        <p>
          Pay £1 with your own card or Apple Pay to check that payments go through, the address form works, and the receipt
          and order emails arrive. Only you can see this; visitors can&rsquo;t buy anything for £1.
        </p>
        <p>Afterwards, refund it in Stripe: Payments, open the £1 payment, then Refund.</p>
      </div>
      <div className="mt-6 flex flex-wrap items-center gap-4">
        <Button type="button" onClick={start} busy={busy}>
          {busy ? "Opening the payment page…" : "Pay £1 test"}
        </Button>
      </div>
      {error ? (
        <div className="mt-5">
          <Notice tone="error">{error}</Notice>
        </div>
      ) : null}
    </section>
  );
}
