import { OrderList } from "@/components/admin/OrderList";
import { PageHeading } from "@/components/admin/PageHeading";
import { Notice } from "@/components/admin/ui";
import { getOrders } from "@/lib/admin-data";
import { isMailConfigured } from "@/lib/mail";
import { isStripeConfigured } from "@/lib/stripe";
import { isSecretKeyConfigured } from "@/lib/supabase/secret";

export default async function OrdersPage() {
  const { orders, missingTable } = await getOrders();
  const missing = [
    missingTable && "run supabase/migrations/20261226000000_orders.sql in the Supabase SQL Editor",
    !isSecretKeyConfigured && "add SUPABASE_SECRET_KEY in Vercel",
    !isStripeConfigured && "add STRIPE_SECRET_KEY in Vercel",
    !process.env.STRIPE_WEBHOOK_SECRET && "add the Stripe webhook and STRIPE_WEBHOOK_SECRET in Vercel",
    !isMailConfigured && "add GMAIL_APP_PASSWORD (or RESEND_API_KEY) in Vercel so invoices are emailed",
  ].filter(Boolean) as string[];

  return (
    <>
      <PageHeading
        title="Orders"
        lede="Print orders from the shop. Each paid order gets an invoice number and its invoice is emailed to the customer, with a copy to you."
      />
      {missing.length ? (
        <div className="mb-8">
          <Notice tone="error">To finish setting up orders, {missing.join(", then ")}. The README explains each step.</Notice>
        </div>
      ) : null}
      <OrderList orders={orders} />
    </>
  );
}
