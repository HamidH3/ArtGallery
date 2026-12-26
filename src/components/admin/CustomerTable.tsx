"use client";

import { ChevronRight, Search } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { formatPrice } from "@/content/prints";
import { customerHref, customerNumber } from "@/lib/shop/customer-links";

export interface CustomerRow {
  key: string;
  number: number;
  name: string;
  email: string;
  city: string;
  orderCount: number;
  spent: number;
  lastOrderAt: string;
  latestInvoice: string | null;
}

const dayFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/London" });

type Sort = "recent" | "number" | "spent" | "name";

export function CustomerTable({ customers }: { customers: CustomerRow[] }) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("recent");

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = customers.filter(
      (c) => !q || [c.name, c.email, c.city, c.latestInvoice ?? "", customerNumber(c.number)].some((v) => v.toLowerCase().includes(q)),
    );
    const by: Record<Sort, (a: CustomerRow, b: CustomerRow) => number> = {
      recent: (a, b) => b.lastOrderAt.localeCompare(a.lastOrderAt),
      number: (a, b) => a.number - b.number,
      spent: (a, b) => b.spent - a.spent,
      name: (a, b) => a.name.localeCompare(b.name),
    };
    return [...list].sort(by[sort]);
  }, [customers, query, sort]);

  if (!customers.length) {
    return (
      <p className="font-display text-[1.35rem] italic text-umber">
        No customers yet. They appear here after their first paid order, or when you record a past order.
      </p>
    );
  }

  const orders = customers.reduce((n, c) => n + c.orderCount, 0);
  const takings = customers.reduce((n, c) => n + c.spent, 0);
  const returning = customers.filter((c) => c.orderCount > 1).length;

  return (
    <div>
      <dl className="customer-stats">
        <div>
          <dt>Customers</dt>
          <dd>{customers.length}</dd>
        </div>
        <div>
          <dt>Orders</dt>
          <dd>{orders}</dd>
        </div>
        <div>
          <dt>Total sales</dt>
          <dd>{formatPrice(takings)}</dd>
        </div>
        <div>
          <dt>Came back for more</dt>
          <dd>{returning}</dd>
        </div>
      </dl>

      <div className="mb-6 flex flex-wrap items-center gap-4">
        <label className="relative min-w-[16rem] flex-1">
          <span className="sr-only">Search customers</span>
          <Search size={16} strokeWidth={1.6} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-umber" aria-hidden />
          <input className="admin-input pl-9" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name, email, town or invoice number" />
        </label>
        <label className="flex items-center gap-2 text-[0.98rem] text-umber">
          Sort by
          <select className="admin-input w-auto" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
            <option value="recent">Latest order</option>
            <option value="number">Customer number</option>
            <option value="spent">Total spent</option>
            <option value="name">Name</option>
          </select>
        </label>
      </div>

      <div className="customer-table" role="table" aria-label="Customers">
        <div className="customer-row customer-head" role="row">
          <span role="columnheader">No.</span>
          <span role="columnheader">Customer</span>
          <span role="columnheader" className="text-right">Orders</span>
          <span role="columnheader" className="text-right">Spent</span>
          <span role="columnheader">Latest order</span>
          <span role="columnheader">Latest invoice</span>
          <span aria-hidden />
        </div>
        {shown.map((c) => (
          <Link key={c.key} href={customerHref(c.email)} className="customer-row" role="row">
            <span role="cell" className="customer-no">
              {customerNumber(c.number)}
            </span>
            <span role="cell" className="min-w-0">
              <span className="block truncate font-semibold text-ink">{c.name}</span>
              <span className="block truncate text-[0.92rem] text-umber">
                {c.email}
                {c.city ? ` · ${c.city}` : ""}
              </span>
            </span>
            <span role="cell" className="customer-num" data-label="Orders">
              {c.orderCount}
            </span>
            <span role="cell" className="customer-num" data-label="Spent">
              {formatPrice(c.spent)}
            </span>
            <span role="cell" data-label="Latest order">
              {dayFormat.format(new Date(c.lastOrderAt))}
            </span>
            <span role="cell" data-label="Invoice" className="tracking-[0.03em]">
              {c.latestInvoice ?? "—"}
            </span>
            <ChevronRight size={18} strokeWidth={1.5} className="customer-chevron" aria-hidden />
          </Link>
        ))}
        {!shown.length ? <p className="px-4 py-6 text-[1.02rem] text-umber">No customers match.</p> : null}
      </div>
    </div>
  );
}
