import Link from "next/link";
import { CustomerTable } from "@/components/admin/CustomerTable";
import { PageHeading } from "@/components/admin/PageHeading";
import { Notice } from "@/components/admin/ui";
import { getCustomers } from "@/lib/admin-data";

export default async function CustomersPage() {
  const { customers, missingTable } = await getCustomers();
  return (
    <>
      <PageHeading
        title="Customers"
        lede="Everyone who has bought from you, with their orders and invoices. Select a customer to see their details and every invoice."
        actions={
          <Link href="/admin/customers/new" className="admin-button admin-button-primary">
            Record a past order
          </Link>
        }
      />
      {missingTable ? (
        <div className="mb-8">
          <Notice tone="error">
            Run supabase/migrations/20261226000000_orders.sql in the Supabase SQL Editor to set up customers and orders.
          </Notice>
        </div>
      ) : null}
      <CustomerTable
        customers={customers.map((c) => ({
          key: c.key,
          number: c.number,
          name: c.name,
          email: c.email,
          city: c.address.at(-1) ?? "",
          orderCount: c.orderCount,
          spent: c.spent,
          lastOrderAt: c.lastOrderAt,
          latestInvoice: c.latestInvoice,
        }))}
      />
    </>
  );
}
