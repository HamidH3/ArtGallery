import { ArrowLeft, Mail } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { OrderCard } from "@/components/admin/OrderList";
import { PageHeading } from "@/components/admin/PageHeading";
import { formatPrice } from "@/content/prints";
import { getCustomers } from "@/lib/admin-data";
import { customerNumber } from "@/lib/shop/customer-links";

const dayFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/London" });

function decodeKey(key: string) {
  try {
    return Buffer.from(key, "base64url").toString("utf8").trim().toLowerCase();
  } catch {
    return "";
  }
}

export default async function CustomerPage({ params }: PageProps<"/admin/customers/[customer]">) {
  const { customer: key } = await params;
  const email = decodeKey(key);
  if (!email.includes("@")) notFound();
  const { customers } = await getCustomers();
  const c = customers.find((x) => x.key === email);
  if (!c) notFound();

  const facts: [string, string][] = [
    ["Customer number", customerNumber(c.number)],
    ["Customer since", dayFormat.format(new Date(c.firstOrderAt))],
    ["Orders", String(c.orderCount)],
    ["Items bought", String(c.itemCount)],
    ["Total spent", formatPrice(c.spent)],
    ["Latest order", dayFormat.format(new Date(c.lastOrderAt))],
  ];

  return (
    <>
      <Link href="/admin/customers" className="admin-link mb-6 inline-flex items-center gap-2 text-[0.98rem]">
        <ArrowLeft size={15} strokeWidth={1.6} aria-hidden /> All customers
      </Link>
      <PageHeading
        title={c.name}
        lede={`${customerNumber(c.number)} · ${c.orderCount} ${c.orderCount === 1 ? "order" : "orders"} · ${formatPrice(c.spent)} spent`}
        actions={
          <a href={`mailto:${encodeURIComponent(c.email)}`} className="admin-button admin-button-secondary inline-flex items-center gap-2">
            <Mail size={15} strokeWidth={1.6} aria-hidden /> Email {c.name.split(" ")[0]}
          </a>
        }
      />

      <div className="mb-12 grid gap-6 lg:grid-cols-[1fr_1.3fr]">
        <section className="admin-panel">
          <h2 className="admin-panel-title">Contact and delivery</h2>
          <div className="space-y-1 text-[1.02rem] leading-relaxed text-ink">
            <p>
              <a className="admin-link" href={`mailto:${encodeURIComponent(c.email)}`}>
                {c.email}
              </a>
            </p>
            {c.phone ? <p>{c.phone}</p> : <p className="text-umber italic">No phone number</p>}
            <div className="pt-3">
              {c.address.length ? c.address.map((line) => <p key={line}>{line}</p>) : <p className="text-umber italic">No address</p>}
            </div>
          </div>
          <p className="admin-hint mt-4">From their latest order.</p>
        </section>
        <section className="admin-panel">
          <h2 className="admin-panel-title">At a glance</h2>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
            {facts.map(([label, value]) => (
              <div key={label}>
                <dt className="text-[0.9rem] text-umber">{label}</dt>
                <dd className="mt-1 font-display text-[1.35rem] leading-tight text-ink">{value}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>

      <h2 className="mb-6 font-display text-[1.9rem] font-light text-ink">Orders and invoices</h2>
      <ul className="grid gap-6">
        {c.orders.map((o) => (
          <OrderCard key={o.id} order={o} showCustomerLink={false} />
        ))}
      </ul>
    </>
  );
}
